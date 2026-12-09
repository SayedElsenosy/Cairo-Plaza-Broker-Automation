import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {requestConnectionControl,connectionGuard} from '../../src/connection-control.mjs';
import {runConnectionCommand} from '../src/connection-commands.mjs';
import {runCloud} from '../src/cloud-runner.mjs';
import {createSenderDashboard} from '../../api/sender-dashboard.mjs';
async function fixture(){
 const pg=new PGlite();await pg.exec('CREATE ROLE broker_local_sender; CREATE ROLE broker_runtime;');
 for(const name of ['001_initial','004_payment_plan','006_campaign_identity','007_group_schedule_drafts','008_local_sender','009_copy_engine','010_cloudflare_copy_engine','011_campaign_queue','012_cloud_sender','013_sender_safety','014_connection_controls','015_delivery_reports','016_campaign_dispatch_identity','018_whatsapp_sent_text','019_campaign_recovery'])
  await pg.exec(await readFile(new URL('../../db/'+name+'.sql',import.meta.url),'utf8'));
 function tag(db){const sql=(p,...v)=>db.query(p.reduce((s,x,i)=>s+(i?'$'+i:'')+x,''),v).then(r=>r.rows);sql.transaction=fn=>db.transaction(tx=>fn(tag(tx)));return sql;}
 const sql=tag(pg);
 await sql`UPDATE wa_sender_settings SET auto_enabled=true,manual_enabled=true`;
 await sql`UPDATE wa_link_state SET session_ready=true,next_send_at=now()+interval '1 hour'`;
 await sql`INSERT INTO wa_auth_state VALUES('creds','main','synthetic-encrypted-session')`;
 await sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES('synthetic','123456@g.us',now(),true)`;
 await sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('123456@g.us','synthetic')`;
 return {pg,sql,db:{sql,heartbeat:async()=>{}}};
}
const noSend=async()=>{throw Error('must never send');};
const wait=async(_wa,{guard})=>guard();
async function api(f,body,{origin='https://cairo-plaza-broker-automation.vercel.app',authorized=true,trigger=async()=>false}={}){
 const handler=createSenderDashboard({dbFactory:()=>f.sql,authorize:async()=>authorized,trigger});
 const res={setHeader(){},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};
 await handler({method:'POST',headers:{origin},body},res);return res;
}
test('authenticated control immediately pauses sending; preserves session, mappings and pacing until worker confirms',async()=>{
 const f=await fixture();try{
  assert.equal((await api(f,{action:'disconnect'},{authorized:false})).code,401);
  assert.equal((await api(f,{action:'qr'},{origin:'https://evil.invalid'})).code,403);
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_commands`)[0].n,0);
  const res=await api(f,{action:'qr'});assert.equal(res.code,202);assert.equal(res.body.command.kind,'link');
  const [s]=await f.sql`SELECT * FROM wa_sender_settings`;assert.equal(s.auto_enabled,false);assert.equal(s.manual_enabled,false);
  const [r]=await f.sql`SELECT * FROM wa_link_state`;assert.equal(r.connection_enabled,false);assert.equal(r.session_ready,true);assert.equal(Number(r.control_generation),1);assert.ok(new Date(r.next_send_at)>new Date());
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_auth_state`)[0].n,1);
  const [g]=await f.sql`SELECT * FROM broker_groups`;assert.equal(g.enabled,true);assert.ok(g.permission_verified_at);
  assert.equal((await api(f,{action:'settings',auto:true,manual:true,min:10,max:15,limit:50})).code,409);
  await assert.rejects(()=>connectionGuard(f.sql,0));
 }finally{await f.pg.close();}
});
test('disconnect revokes remote device and flushes before deleting only project auth; refreshes do not reconnect afterwards',async()=>{
 const f=await fixture();try{
  await requestConnectionControl(f.sql,'disconnect');const events=[];
  const makeWhatsApp=async o=>{assert.equal(o.allowDisabled,true);return {start:async()=>events.push('start'),logout:async()=>events.push('logout'),stop:async()=>{assert.equal((await f.sql`SELECT count(*)::int n FROM wa_auth_state`)[0].n,1);events.push('flush');},send:noSend};};
  assert.equal(await runConnectionCommand({db:f.db,makeWhatsApp,wait}),'disconnected');
  assert.deepEqual(events,['start','logout','flush']);
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_auth_state`)[0].n,0);
  const [r]=await f.sql`SELECT * FROM wa_link_state`;assert.equal(r.session_ready,false);assert.equal(r.connection_enabled,false);assert.equal(r.qr_data_url,null);
  assert.equal((await f.sql`SELECT active FROM whatsapp_group_directory`)[0].active,false);
  assert.equal((await f.sql`SELECT enabled FROM broker_groups`)[0].enabled,true);
  await f.sql`INSERT INTO wa_commands(kind) VALUES('refresh-groups')`;
  assert.equal(await runConnectionCommand({db:f.db,makeWhatsApp:()=>{throw Error('must not reconnect')},wait}),'control_idle');
 }finally{await f.pg.close();}
});
test('QR renewal revokes old session, publishes fresh QR and clears it on linking; switches stay off',async()=>{
 const f=await fixture();try{
  await requestConnectionControl(f.sql,'link');let instances=0,stops=0,logouts=0,refreshes=0;
  const makeWhatsApp=async()=>{
   const old=++instances===1;
   return {start:async()=>{if(!old){assert.equal((await f.sql`SELECT count(*)::int n FROM wa_auth_state`)[0].n,0);await f.sql`UPDATE wa_link_state SET qr_data_url='synthetic-qr',qr_expires_at=now()+interval '45 seconds'`;}},
    logout:async()=>{assert.ok(old);logouts++;},stop:async()=>{stops++;},refreshGroups:async()=>{refreshes++;},send:noSend};
  };
  const scan=async(wa,opts)=>{await wait(wa,opts);if(instances===2){assert.equal((await f.sql`SELECT qr_data_url FROM wa_link_state`)[0].qr_data_url,'synthetic-qr');await f.sql`INSERT INTO wa_auth_state VALUES('creds','main','new-synthetic-session')`;}};
  assert.equal(await runConnectionCommand({db:f.db,makeWhatsApp,wait:scan}),'linked');
  assert.equal(instances,2);assert.equal(logouts,1);assert.equal(stops,2);assert.equal(refreshes,1);
  const [r]=await f.sql`SELECT * FROM wa_link_state`;assert.equal(r.connection_enabled,true);assert.equal(r.session_ready,true);assert.equal(r.qr_data_url,null);
  const [s]=await f.sql`SELECT * FROM wa_sender_settings`;assert.equal(s.auto_enabled,false);assert.equal(s.manual_enabled,false);
  assert.equal((await f.sql`SELECT result FROM wa_commands`)[0].result,'linked');
 }finally{await f.pg.close();}
});
test('disconnect during QR supersedes old generation and prevents old link completion',async()=>{
 const f=await fixture();try{
  await f.sql`UPDATE wa_link_state SET session_ready=false`;await requestConnectionControl(f.sql,'link');let stopped=0;
  const makeWhatsApp=async()=>({start:async()=>{},stop:async()=>{stopped++;},send:noSend,refreshGroups:noSend});
  const cancel=async(_wa,{guard})=>{await requestConnectionControl(f.sql,'disconnect');await guard();};
  assert.equal(await runConnectionCommand({db:f.db,makeWhatsApp,wait:cancel}),'control_superseded');
  assert.equal(stopped,1);
  const [r]=await f.sql`SELECT * FROM wa_link_state`;assert.equal(r.connection_enabled,false);assert.equal(r.session_ready,false);assert.equal(Number(r.control_generation),2);
  const commands=await f.sql`SELECT kind,result,done_at FROM wa_commands ORDER BY id`;assert.equal(commands[0].result,'superseded');assert.equal(commands[1].done_at,null);
 }finally{await f.pg.close();}
});
test('revoke failure preserves existing auth, caps retries at three and dry-run never processes controls',async()=>{
 const f=await fixture();try{
  await requestConnectionControl(f.sql,'disconnect');let starts=0,stops=0;
  const makeWhatsApp=async()=>({start:async()=>{starts++;},logout:async()=>{throw Error('synthetic network failure');},stop:async()=>{stops++;},send:noSend});
  assert.equal(await runCloud({db:f.db,env:{},mode:'manage',dryRun:true,makeWhatsApp}),'dry_run_controls');assert.equal(starts,0);
  for(let i=0;i<3;i++){await f.sql`UPDATE wa_commands SET retry_at=now()`;assert.equal(await runConnectionCommand({db:f.db,makeWhatsApp,wait}),'control_failed');}
  assert.equal(starts,3);assert.equal(stops,3);
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_auth_state`)[0].n,1);
  const [c]=await f.sql`SELECT * FROM wa_commands`;assert.equal(c.attempts,3);assert.ok(c.done_at);
  assert.equal(await runConnectionCommand({db:f.db,makeWhatsApp:noSend,wait}),'control_idle');
 }finally{await f.pg.close();}
});
test('explicit refresh in cloud management preserves auth and does not revoke or send',async()=>{
 const f=await fixture();try{
  await f.sql`INSERT INTO wa_commands(kind) VALUES('refresh-groups')`;let refreshes=0;
  const makeWhatsApp=async()=>({start:async()=>{},stop:async()=>{},refreshGroups:async()=>{refreshes++;},logout:noSend,send:noSend});
  assert.equal(await runConnectionCommand({db:f.db,makeWhatsApp,wait}),'groups_refreshed');assert.equal(refreshes,1);
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_auth_state`)[0].n,1);
 }finally{await f.pg.close();}
});
test('repeated QR clicks reuse pending request and wake it without clearing session again',async()=>{
 const f=await fixture();try{
  let wakes=0;const trigger=async()=>{wakes++;return true;};
  const one=await api(f,{action:'qr'},{trigger});
  const two=await api(f,{action:'qr'},{trigger});
  assert.equal(one.body.status,'starting');assert.equal(one.body.command.id,two.body.command.id);
  assert.equal(Number((await f.sql`SELECT control_generation FROM wa_link_state`)[0].control_generation),1);
  await f.sql`UPDATE wa_commands SET result='waiting_scan'`;await f.sql`UPDATE wa_link_state SET heartbeat_at=now()`;
  await api(f,{action:'qr'},{trigger});assert.equal(wakes,2);
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_auth_state`)[0].n,1);
 }finally{await f.pg.close();}
});
