import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {runCloud,directDatabaseUrl} from '../src/cloud-runner.mjs';
import {cairoDate} from '../../src/offer-client.mjs';
import {createDeliveryReports} from '../../api/delivery-reports.mjs';
export async function cloudFixture(){
 const pg=new PGlite();await pg.exec('CREATE ROLE broker_local_sender; CREATE ROLE broker_runtime;');
 for(const name of ['001_initial','004_payment_plan','006_campaign_identity','007_group_schedule_drafts','008_local_sender','009_copy_engine','010_cloudflare_copy_engine','011_campaign_queue','012_cloud_sender','013_sender_safety','014_connection_controls','015_delivery_reports','016_campaign_dispatch_identity','018_whatsapp_sent_text','019_campaign_recovery']){
  await pg.exec(await readFile(new URL('../../db/'+name+'.sql',import.meta.url),'utf8'));
 }
 function tag(db){const sql=(p,...v)=>db.query(p.reduce((s,x,i)=>s+(i?'$'+i:'')+x,''),v).then(r=>r.rows);sql.transaction=fn=>db.transaction(tx=>fn(tag(tx)));return sql;}
 const sql=tag(pg);await sql`UPDATE wa_link_state SET session_ready=true`;return {pg,sql,db:{sql,heartbeat:async()=>{}}};
}
test('rejects pooled URL without exposing credentials',()=>{
 assert.equal(directDatabaseUrl('postgres://u:private@ep-one.neon.tech/db'),'postgres://u:private@ep-one.neon.tech/db');
 assert.throws(()=>directDatabaseUrl('postgres://u:private@ep-one-pooler.neon.tech/db'),e=>!e.message.includes('private'));
 assert.throws(()=>directDatabaseUrl('https://example.com'));
});
test('dry-run and idle paths never construct a WhatsApp connection; expired QR is erased',async()=>{
 const f=await cloudFixture();try{
 await f.sql`UPDATE wa_link_state SET qr_data_url='private',qr_expires_at=now()-interval '1 minute'`;
 const makeWhatsApp=()=>{throw Error('must never connect')};
 assert.equal(await runCloud({db:f.db,env:{},makeWhatsApp}),'dry_run_idle');
 assert.equal(await runCloud({db:f.db,env:{SENDER_SEND_ENABLED:'true'},dryRun:false,makeWhatsApp}),'idle');
 const [r]=await f.sql`SELECT qr_data_url,cloud_success_at FROM wa_link_state`;
 assert.equal(r.qr_data_url,null);assert.ok(r.cloud_success_at);
 assert.equal((await f.sql`SELECT count(*)::int n FROM wa_attempts`)[0].n,0);
 }finally{await f.pg.close();}
});
test('one invocation processes one mocked group, persists pacing and always closes',async()=>{
 const f=await cloudFixture();try{
 for(const jid of ['123456@g.us','234567@g.us']){
  const [g]=await f.sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES(${jid},${jid},now(),true) RETURNING id`;
  await f.sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES(${jid},'synthetic')`;
  await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid) VALUES(${g.id},${cairoDate()},'test',${jid})`;
 }
 await f.sql`UPDATE wa_sender_settings SET manual_enabled=true`;
 let sends=0,stops=0,starts=0;
 const makeWhatsApp=async()=>({start:async()=>{starts++},stop:async()=>{stops++},isLinked:()=>true,assertGroup:async()=>{},refreshGroups:async()=>{},send:async()=>{sends++;return {key:{id:'mock-receipt'}}}});
 assert.equal(await runCloud({db:f.db,env:{},makeWhatsApp}),'dry_run_due');assert.equal(starts,0);
 assert.equal(await runCloud({db:f.db,env:{},dryRun:false,makeWhatsApp}),'send_disabled');assert.equal(starts,0);
 assert.equal(await runCloud({db:f.db,env:{SENDER_SEND_ENABLED:'true'},dryRun:false,makeWhatsApp}),'sent');
 assert.equal(sends,1);assert.equal(stops,1);
 const [r]=await f.sql`SELECT next_send_at FROM wa_link_state`;
 assert.ok(new Date(r.next_send_at)-Date.now()>9*60000);
 assert.equal(await runCloud({db:f.db,env:{SENDER_SEND_ENABLED:'true'},dryRun:false,makeWhatsApp}),'idle');
 assert.equal(starts,1);
 }finally{await f.pg.close();}
});
test('link and failed connections clear QR and close even when waiting fails',async()=>{
 const f=await cloudFixture();try{
 let stops=0;
 const makeWhatsApp=async()=>({start:async()=>{},stop:async()=>{stops++},isLinked:()=>false});
 await assert.rejects(()=>runCloud({db:f.db,env:{},mode:'link',dryRun:false,makeWhatsApp,wait:async()=>{throw Error('mock timeout')}}));
 assert.equal(stops,1);
 assert.equal((await f.sql`SELECT cloud_result FROM wa_link_state`)[0].cloud_result,'failed');
 }finally{await f.pg.close();}
});

test('manual link services pending refresh, clears QR and never invokes send',async()=>{
 const f=await cloudFixture();try{
 await f.sql`INSERT INTO wa_commands(kind) VALUES('refresh-groups')`;
 let refreshes=0,stops=0;
 const makeWhatsApp=async()=>({
  start:async()=>{await f.sql`UPDATE wa_link_state SET qr_data_url='private',qr_expires_at=now()+interval '1 minute'`;},
  isLinked:()=>true,refreshGroups:async()=>{refreshes++},stop:async()=>{stops++},send:async()=>{throw Error('must not send')}
 });
 assert.equal(await runCloud({db:f.db,env:{},mode:'link',dryRun:false,makeWhatsApp}),'linked');
 assert.equal(refreshes,1);assert.equal(stops,1);
 assert.ok((await f.sql`SELECT done_at FROM wa_commands`)[0].done_at);
 assert.equal((await f.sql`SELECT qr_data_url FROM wa_link_state`)[0].qr_data_url,null);
 assert.equal((await f.sql`SELECT count(*)::int n FROM wa_attempts`)[0].n,0);
 }finally{await f.pg.close();}
});
test('reports enforce login, validate filters, show confirmed vs uncertain sends and retain per-job history',async()=>{
 const f=await cloudFixture();try{
  let authorized=false;
  const handler=createDeliveryReports({dbFactory:()=>f.sql,authorize:async()=>authorized});
  async function get(url='/api/delivery-reports'){const res={setHeader(){},status(c){this.code=c;return this;},json(b){this.body=b;return this;}};await handler({method:'GET',url},res);return res;}
  assert.equal((await get()).code,401);authorized=true;
  assert.equal((await get('/api/delivery-reports?date=2026-02-31')).code,400);
  assert.equal((await get('/api/delivery-reports?status=oops')).code,400);
  const [g]=await f.sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES('synthetic <script>group</script>','123456@g.us',now(),true) RETURNING id`;
  await f.sql`INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) VALUES(${g.id},'11:00',false)`;
  await f.sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('123456@g.us','synthetic')`;
  for(const status of ['sent','uncertain','pending']){
   const [j]=await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid,status) VALUES(${g.id},${cairoDate()},'test','123456@g.us',${status}) RETURNING id`;
   if(status!=='pending')await f.sql`INSERT INTO wa_attempts(job_id,campaign_date,status,network_started,finished_at) VALUES(${j.id},${cairoDate()},${status},true,now())`;
  }
  await f.sql`INSERT INTO wa_worker_runs(mode,result,error,github_run_id) VALUES('send','failed','whatsapp_connection_timeout','123')`;
  const all=await get();assert.equal(all.code,200);assert.equal(all.body.total,3);
  assert.equal(all.body.rows.find(x=>x.status==='sent').history.length,1);
  assert.ok(all.body.rows.find(x=>x.status==='pending').waiting_reason);
  assert.equal(all.body.summary.find(x=>x.status==='sent').count,1);
  assert.match(all.body.runs[0].reason,/واتساب/);
  assert.equal((await get('/api/delivery-reports?status=sent')).body.total,1);
  assert.equal((await get('/api/delivery-reports?search=no-match')).body.total,0);
  assert.equal((await get('/api/delivery-reports?scope=invalid')).code,400);
  await f.sql`UPDATE broker_group_schedule_drafts SET paused=true WHERE group_id=${g.id}`;
  const paused=await get();assert.equal(paused.body.scope,'active');assert.equal(paused.body.total,0);assert.deepEqual(paused.body.summary,[]);
  const history=await get('/api/delivery-reports?scope=all');assert.equal(history.body.total,3);assert.equal(history.body.rows[0].group_active,false);assert.equal(history.body.summary.find(x=>x.status==='sent').count,1);
  assert.equal((await get('/api/delivery-reports?scope=inactive&status=sent')).body.total,1);
  await f.sql`UPDATE broker_group_schedule_drafts SET paused=false WHERE group_id=${g.id}`;
  await f.sql`UPDATE broker_groups SET enabled=false WHERE id=${g.id}`;assert.equal((await get()).body.total,0);
  await f.sql`UPDATE broker_groups SET enabled=true WHERE id=${g.id}`;
  await f.sql`UPDATE whatsapp_group_directory SET active=false`;assert.equal((await get()).body.total,0);
  await f.sql`UPDATE whatsapp_group_directory SET active=true`;assert.equal((await get()).body.total,3);
  assert.equal((await f.sql`SELECT count(*)::int AS n FROM wa_jobs`)[0].n,3);
 }finally{await f.pg.close();}
});
test('probe never sends, logs precise connection failure and retains session',async()=>{
 const f=await cloudFixture();try{
  await assert.rejects(()=>runCloud({db:f.db,env:{GITHUB_RUN_ID:'123'},mode:'probe',dryRun:false,
   makeWhatsApp:async()=>({start:async()=>{},stop:async()=>{},isLinked:()=>false,send:()=>{throw Error('never send');}}),
   wait:async()=>{throw Error('whatsapp_connection_closed_408');}}));
  const [run]=await f.sql`SELECT * FROM wa_worker_runs ORDER BY id DESC LIMIT 1`;assert.equal(run.result,'failed');assert.equal(run.error,'whatsapp_connection_closed_408');assert.ok(run.finished_at);
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_attempts`)[0].n,0);
 }finally{await f.pg.close();}
});
test('successful probe excludes sends, group sync and QR even when a job already exists',async()=>{
 const f=await cloudFixture();try{
  const [g]=await f.sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES('synthetic','123456@g.us',now(),true) RETURNING id`;
  await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid) VALUES(${g.id},${cairoDate()},'auto','123456@g.us')`;
  const makeWhatsApp=async options=>{
   assert.equal(options.syncGroups,false);assert.equal(options.allowQr,false);
   return {start:async()=>{},stop:async()=>{},isLinked:()=>true,
    send:()=>assert.fail('probe tried to send'),refreshGroups:()=>assert.fail('probe tried to sync')};
  };
  assert.equal(await runCloud({db:f.db,env:{SENDER_SEND_ENABLED:'true'},mode:'probe',dryRun:false,makeWhatsApp}),'connected_probe');
  const [job]=await f.sql`SELECT status FROM wa_jobs`;
  assert.equal(job.status,'pending');
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_attempts`)[0].n,0);
 }finally{await f.pg.close();}
});
