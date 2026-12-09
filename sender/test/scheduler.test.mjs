import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {createScheduler,deliver} from '../src/scheduler.mjs';
import {allowed,cairoTime,gapMs} from '../src/policy.mjs';
import {cipher,useDbAuthState} from '../src/auth-state.mjs';
import {cairoDate} from '../../src/offer-client.mjs';
import {createSenderDashboard} from '../../api/sender-dashboard.mjs';
import {createDailyCampaign} from '../../src/campaign.mjs';
import {fixture as offerFixture,demoUnits} from '../../src/fixture.mjs';
import {importDirectory} from '../../src/import-groups.mjs';
import {syncDirectory} from '../src/group-directory.mjs';
export function sqlFor(db){const sql=(p,...v)=>db.query(p.reduce((s,x,i)=>s+(i?'$'+i:'')+x,''),v).then(r=>r.rows);sql.transaction=fn=>db.transaction(tx=>fn(sqlFor(tx)));return sql;}
async function fixture(){
 const db=new PGlite();await db.exec('CREATE ROLE broker_local_sender; CREATE ROLE broker_runtime;');
 for(const name of ['001_initial.sql','004_payment_plan.sql','006_campaign_identity.sql','007_group_schedule_drafts.sql','008_local_sender.sql','009_copy_engine.sql','010_cloudflare_copy_engine.sql','011_campaign_queue.sql','012_cloud_sender.sql','013_sender_safety.sql','014_connection_controls.sql','015_delivery_reports.sql','016_campaign_dispatch_identity.sql','018_whatsapp_sent_text.sql','019_campaign_recovery.sql'])await db.exec(await readFile(new URL('../../db/'+name,import.meta.url),'utf8'));
 const sql=sqlFor(db);await sql`UPDATE wa_link_state SET session_ready=true`;await sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES('test','123456@g.us',now(),true)`;
 await sql`INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) VALUES(1,'00:00',false)`;
 await sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('123456@g.us','test')`;
 let sends=0,prepares=0,restores=0;
 const wa={isLinked:()=>true,assertGroup:async()=>{},refreshGroups:async()=>{},send:async()=>{sends++;return {key:{id:'receipt'}};}};
 const pipeline={clientFactory:()=>({}),prepare:async()=>{prepares++;return {}},restore:async(_,saved)=>{restores++;return {...saved,pdf:Buffer.from('%PDF-1.4')}}};
 const scheduler=createScheduler({sql,wa,env:{},...pipeline});
 return {db,sql,wa,scheduler,pipeline,counts:()=>({sends,prepares,restores})};
}
async function bindSavedCampaign(sql,date){
 const [q]=await sql`INSERT INTO campaign_queue(name,start_date,status,unit_code,floor,payment_plan_id,snapshot,snapshot_hash,summary_hash,message_draft,post,generated_on,activated_date)
 SELECT 'reviewed',campaign_date,'activated',unit_code,floor,payment_plan_id,'{}'::jsonb,snapshot_hash,summary_hash,'{}'::jsonb,post,campaign_date,campaign_date FROM campaigns WHERE campaign_date=${date}::date RETURNING id`;
 await sql`UPDATE campaigns SET queue_id=${q.id},queue_version=0 WHERE campaign_date=${date}::date`;
}
test('Cairo boundaries, explicit switches, group permission, pause and matching jid',()=>{
 assert.equal(cairoTime(new Date('2026-11-28T22:00:00Z')),'00:00');
 const s={auto_enabled:true,manual_enabled:false},g={enabled:true,paused:false,permission_verified_at:'yes',provider_group_id:'123456@g.us'},j={kind:'auto',jid:'123456@g.us',campaign_date:'2026-11-28'},now=new Date('2026-11-28T12:00:00Z');
 assert.equal(allowed(s,g,j,now),true);
 for(const wrong of [{enabled:false},{paused:true},{permission_verified_at:null},{provider_group_id:'other@g.us'}])assert.equal(allowed(s,{...g,...wrong},j,now),false);
 assert.equal(allowed({...s,auto_enabled:false},g,j,now),false);assert.equal(allowed(s,g,{...j,kind:'test'},now),false);
 assert.equal(allowed(s,g,{...j,campaign_date:'2026-11-27'},now),false);
 assert.equal(gapMs({gap_min:10,gap_max:15},()=>0),600000);assert.ok(gapMs({gap_min:10,gap_max:15},()=>0.999)<900000);
});
test('delivery retries preflight errors, holds uncertain sends, does not send without reservation',async()=>{
 const events=[];const defaults={preflight:async()=>42,reserve:async()=>1,send:async()=>({key:{id:'x'}}),finish:async()=>events.push('sent'),retry:async()=>events.push('retry'),uncertain:async()=>events.push('uncertain')};
 assert.equal(await deliver({...defaults,preflight:async()=>{throw Error()}}),'retry');
 assert.equal(await deliver({...defaults,reserve:async()=>null}),'deferred');
 assert.equal(await deliver({...defaults,send:async()=>{throw Error()}}),'uncertain');
 assert.deepEqual(events,['retry','uncertain']);
});
test('AES session round trip, tamper/wrong key rejection, Buffer and sync key persistence',async()=>{
 const f=await fixture();try{
 const key=Buffer.alloc(32,7).toString('base64'),box=cipher(key);const encrypted=box.seal({secret:Buffer.from('private')});
 assert.ok(!encrypted.includes('private'));assert.deepEqual(box.open(encrypted),{secret:Buffer.from('private')});assert.throws(()=>cipher(Buffer.alloc(32,8).toString('base64')).open(encrypted));
 const a=await useDbAuthState(f.sql,key);await a.saveCreds();await a.state.keys.set({'session':{'test':{b:Buffer.from('abc')}},'app-state-sync-key':{'sync':{keyData:Buffer.from('key')}}});
 const b=await useDbAuthState(f.sql,key);assert.deepEqual(b.state.creds.noiseKey,a.state.creds.noiseKey);assert.deepEqual((await b.state.keys.get('session',['test'])).test.b,Buffer.from('abc'));
 assert.deepEqual(Buffer.from((await b.state.keys.get('app-state-sync-key',['sync'])).sync.keyData),Buffer.from('key'));
 await b.state.keys.set({session:{test:null}});assert.equal((await b.state.keys.get('session',['test'])).test,null);
 await assert.rejects(()=>useDbAuthState(f.sql,Buffer.alloc(32,8).toString('base64')));
 }finally{await f.db.close();}
});
test('migration twice, defaults disabled, tests obey switch, durable cap and pacing after restart',async()=>{
 const f=await fixture();try{
 await f.db.exec(await readFile(new URL('../../db/008_local_sender.sql',import.meta.url),'utf8'));
 await f.scheduler.initialize();await f.scheduler.tick();assert.deepEqual(f.counts(),{sends:0,prepares:0,restores:0});
 const date=cairoDate();await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid) VALUES(1,${date}::date,'test','123456@g.us')`;
 await f.scheduler.tick();assert.equal(f.counts().sends,0);
 await f.sql`UPDATE wa_sender_settings SET manual_enabled=true,daily_limit=1 WHERE id=1`;
 await f.scheduler.tick();assert.equal(f.counts().sends,1);
 const [job]=await f.sql`SELECT status FROM wa_jobs`;assert.equal(job.status,'sent');
 const restarted=createScheduler({sql:f.sql,wa:f.wa,env:{},...f.pipeline});await restarted.initialize();
 await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid) VALUES(1,${date}::date,'test','123456@g.us')`;
 await restarted.tick();assert.equal(f.counts().sends,1);
 await f.sql`UPDATE wa_link_state SET next_send_at=now()-interval '1 minute' WHERE id=1`;
 await restarted.tick();assert.equal(f.counts().sends,1); // cap still applies after process restart
 }finally{await f.db.close();}
});
test('auto catches up same day, uses restore before each send, stale offers never sent, retry after 30 min',async()=>{
 const f=await fixture();try{
 const date=cairoDate();await f.sql`UPDATE campaign_settings SET daily_time='00:00'`;await f.sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,summary_hash,payment_plan_id,post) VALUES(${date},'A','first',${'a'.repeat(64)},${'b'.repeat(64)},'plan','post')`;await bindSavedCampaign(f.sql,date);
 await f.sql`UPDATE wa_sender_settings SET auto_enabled=true WHERE id=1`;
 f.wa.assertGroup=async()=>{throw Error('stale')};await f.scheduler.tick();assert.equal(f.counts().sends,0);
 const [j]=await f.sql`SELECT status,retry_at FROM wa_jobs`;assert.equal(j.status,'retry');assert.ok(new Date(j.retry_at)-Date.now()>29*60000);
 f.wa.assertGroup=async()=>{};await f.scheduler.tick();assert.equal(f.counts().sends,0);
 await f.sql`UPDATE wa_jobs SET retry_at=now()-interval '1 minute'`;await f.scheduler.tick();assert.equal(f.counts().sends,1);assert.equal(f.counts().restores,1);
 await f.scheduler.tick();assert.equal(f.counts().sends,1);assert.equal((await f.sql`SELECT count(*)::int AS n FROM wa_jobs WHERE kind='auto'`)[0].n,1);
 }finally{await f.db.close();}
});
test('changing reviewed campaign during PDF preparation blocks delivery and never substitutes content',async()=>{
 const f=await fixture();try{
  const date=cairoDate();await f.sql`UPDATE campaign_settings SET daily_time='00:00'`;
  await f.sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,summary_hash,payment_plan_id,post) VALUES(${date},'A','first',${'a'.repeat(64)},${'b'.repeat(64)},'plan','post')`;
  await bindSavedCampaign(f.sql,date);await f.sql`UPDATE wa_sender_settings SET auto_enabled=true`;
  const scheduler=createScheduler({sql:f.sql,wa:f.wa,env:{},...f.pipeline,restore:async(_,saved)=>{
   await f.sql`UPDATE campaign_queue SET version=version+1`;
   return {...saved,pdf:Buffer.from('%PDF-1.4')};
  }});
  await scheduler.tick();assert.equal(f.counts().sends,0);
  assert.equal((await f.sql`SELECT count(*)::int n FROM wa_attempts WHERE network_started`)[0].n,0);
  assert.equal((await f.sql`SELECT error FROM wa_jobs`)[0].error,'campaign_identity_changed');
 }finally{await f.db.close();}
});
test('disable while PDF is preparing prevents network send; crash after network start is not retried',async()=>{
 const f=await fixture();try{
 const date=cairoDate();await f.sql`UPDATE wa_sender_settings SET manual_enabled=true`;
 await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid,status) VALUES(1,${date},'test','123456@g.us','sending')`;
 await f.scheduler.initialize();assert.equal((await f.sql`SELECT status FROM wa_jobs`)[0].status,'uncertain');await f.scheduler.tick();assert.equal(f.counts().sends,0);
 await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid) VALUES(1,${date},'test','123456@g.us')`;
 f.wa.assertGroup=async()=>{await f.sql`UPDATE wa_sender_settings SET manual_enabled=false`;};await f.scheduler.tick();assert.equal(f.counts().sends,0);
 }finally{await f.db.close();}
});
test('automatic preparation calls existing pipeline once; concurrent ticks do not overlap',async()=>{
 const f=await fixture();try{
 await f.sql`UPDATE campaign_settings SET daily_time='00:00' WHERE id=1`;
 await f.sql`UPDATE wa_sender_settings SET auto_enabled=true WHERE id=1`;
 const c={...createDailyCampaign(offerFixture,cairoDate(),demoUnits),pdf:Buffer.from('%PDF-1.4')};let n=0;
 await f.sql`INSERT INTO campaign_queue(name,start_date,status,unit_code,floor,payment_plan_id,snapshot,snapshot_hash,summary_hash,message_draft,post,generated_on,next_attempt_at) VALUES('saved',${cairoDate()}::date,'scheduled',${c.code},${c.floor},${c.snapshot.plan.id},${JSON.stringify(c.snapshot)}::jsonb,${c.snapshotHash},${c.summaryHash},${JSON.stringify({template:'reviewed',factsHash:'x'})}::jsonb,${c.post},${cairoDate()}::date,'2020-01-01')`;

 const scheduler=createScheduler({sql:f.sql,wa:{...f.wa,isLinked:()=>false},env:{},...f.pipeline,prepare:async()=>{n++;await new Promise(resolve=>setTimeout(resolve,20));return c;}});
 await Promise.all([scheduler.tick(),scheduler.tick()]);assert.equal(n,1);assert.ok(await f.sql`SELECT id FROM campaigns`);
 await scheduler.tick();assert.equal(n,1);
 }finally{await f.db.close();}
});
function response(){return {statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(d){this.data=d;return this}};}
test('sender dashboard checks auth/origin, validates settings, binds permissions atomically and queues explicit tests',async()=>{
 const f=await fixture();try{
 const headers={origin:'https://cairo-plaza-broker-automation.vercel.app'};
 const denied=createSenderDashboard({dbFactory:()=>f.sql,authorize:async()=>false});const unauth=response();await denied({method:'GET',headers},unauth);assert.equal(unauth.statusCode,401);
 const h=createSenderDashboard({dbFactory:()=>f.sql,authorize:async()=>true});
 async function call(body,origin=headers.origin){const r=response();await h({method:'POST',headers:{origin},body},r);return r;}
 assert.equal((await call({action:'settings',auto:true,manual:true,min:10,max:15,limit:2},'https://evil.invalid')).statusCode,403);
 assert.equal((await call({action:'settings',auto:'true',manual:false,min:10,max:15,limit:2})).statusCode,400);
 assert.equal((await call({action:'settings',auto:false,manual:true,min:15,max:10,limit:2})).statusCode,400);
 assert.equal((await call({action:'settings',auto:false,manual:true,min:10,max:15,limit:2})).statusCode,200);
 assert.equal((await call({action:'group',groupId:'1',jid:'123456@g.us',time:'12:00',paused:false,enabled:true,permitted:false})).statusCode,400);
 assert.equal((await call({action:'group',groupId:'1',jid:'123456@g.us',paused:false,enabled:true,permitted:true})).statusCode,200);
 assert.equal((await call({action:'test',groupId:'1'})).statusCode,200);assert.equal((await call({action:'test',groupId:'1'})).statusCode,409);
 await f.sql`UPDATE wa_link_state SET linked=true,heartbeat_at=now()-interval '2 minutes',qr_data_url='data:image/png;base64,private',qr_expires_at=now()+interval '1 minute'`;
 const state=response();await h({method:'GET',headers},state);assert.equal(state.data.linked,false);assert.equal(state.data.qr,null);assert.ok(!JSON.stringify(state.data).includes('wa_auth_state'));
 }finally{await f.db.close();}
});
test('directory import maps every group, handles duplicate names, repeats safely and never enables publication',async()=>{
 const f=await fixture();try{
 await f.sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('234567@g.us','test'),('345678@g.us','test')`;
 assert.deepEqual(await importDirectory(f.sql),{imported:2,total:3});
 assert.deepEqual(await importDirectory(f.sql),{imported:0,total:3});
 const rows=await f.sql`SELECT g.enabled,g.permission_verified_at,s.paused FROM broker_groups g JOIN broker_group_schedule_drafts s ON s.group_id=g.id WHERE g.provider_group_id<>'123456@g.us'`;
 assert.equal(rows.length,2);for(const r of rows){assert.equal(r.enabled,false);assert.equal(r.permission_verified_at,null);assert.equal(r.paused,true);}
 assert.equal((await f.sql`SELECT count(*)::int AS n FROM wa_jobs`)[0].n,0);
 }finally{await f.db.close();}
});


test('one campaign start gates every group, ignores legacy times and rechecks time before network send',async()=>{
 const f=await fixture();try{
 const at=new Date('2026-11-28T10:00:00Z'),date=cairoDate(at);
 await f.sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,summary_hash,payment_plan_id,post) VALUES(${date},'A','first',${'a'.repeat(64)},${'b'.repeat(64)},'plan','post')`;await bindSavedCampaign(f.sql,date);
 await f.sql`UPDATE wa_sender_settings SET auto_enabled=true`;
 await f.sql`UPDATE campaign_settings SET daily_time='12:01'`;
 await f.sql`UPDATE broker_group_schedule_drafts SET daily_time='00:00'`;
 const scheduler=createScheduler({sql:f.sql,wa:f.wa,env:{},...f.pipeline,now:()=>at});
 await scheduler.tick();assert.equal(f.counts().sends,0);assert.equal((await f.sql`SELECT count(*)::int n FROM wa_jobs`)[0].n,0);
 await f.sql`UPDATE campaign_settings SET daily_time='12:00'`;
 await f.sql`UPDATE wa_link_state SET next_send_at='2020-01-01'`;
 await f.sql`UPDATE broker_group_schedule_drafts SET daily_time='23:59'`;
 await f.sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES('second','234567@g.us',now(),true)`;
 await f.sql`INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) VALUES(2,'00:01',false)`;
 await f.sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('234567@g.us','second')`;
 await scheduler.tick();assert.equal(f.counts().sends,1);assert.equal(f.counts().restores,1);
 assert.equal((await f.sql`SELECT count(*)::int n FROM wa_jobs`)[0].n,2);
 await scheduler.tick();assert.equal(f.counts().sends,1);
 // Move the common start while live preflight is running: do not send.
 await f.sql`UPDATE wa_link_state SET next_send_at='2020-01-01'`;
 f.wa.assertGroup=async()=>{await f.sql`UPDATE campaign_settings SET daily_time='23:59'`;};
 await scheduler.tick();assert.equal(f.counts().sends,1);
 assert.equal((await f.sql`SELECT status FROM wa_jobs WHERE group_id=2`)[0].status,'pending');
 }finally{await f.db.close();}
});

test('changing mapped group always revokes old permission even if request claims permission',async()=>{
 const f=await fixture();try{
 await f.sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('234567@g.us','other')`;
 const h=createSenderDashboard({dbFactory:()=>f.sql,authorize:async()=>true});
 const call=async body=>{const r=response();await h({method:'POST',headers:{origin:'https://cairo-plaza-broker-automation.vercel.app'},body},r);return r;};
 const body={action:'group',groupId:'1',jid:'234567@g.us',paused:false,enabled:true,permitted:true};
 assert.equal((await call(body)).statusCode,200);
 let [g]=await f.sql`SELECT enabled,permission_verified_at,provider_group_id FROM broker_groups WHERE id=1`;
 assert.equal(g.provider_group_id,body.jid);assert.equal(g.enabled,false);assert.equal(g.permission_verified_at,null);
 assert.equal((await call(body)).statusCode,200);
 [g]=await f.sql`SELECT enabled,permission_verified_at FROM broker_groups WHERE id=1`;
 assert.equal(g.enabled,true);assert.ok(g.permission_verified_at);
 }finally{await f.db.close();}
});
test('empty and sharply partial group sync preserve existing groups; full sync may deactivate missing',async()=>{
 const f=await fixture();try{
 const groups=Array.from({length:5},(_,i)=>({id:String(123456+i)+'@g.us',subject:'synthetic '+i}));
 await syncDirectory(f.sql,groups);
 assert.equal((await syncDirectory(f.sql,[])).partial,true);
 assert.equal((await syncDirectory(f.sql,groups.slice(0,1))).partial,true);
 assert.equal((await f.sql`SELECT count(*)::int n FROM whatsapp_group_directory WHERE active`)[0].n,5);
 assert.equal((await syncDirectory(f.sql,groups.slice(0,4))).partial,false);
 assert.equal((await f.sql`SELECT count(*)::int n FROM whatsapp_group_directory WHERE active`)[0].n,4);
 }finally{await f.db.close();}
});
test('preflight failures stop after three attempts across restarts and expose a safe reason',async()=>{
 const f=await fixture();try{
 await f.sql`UPDATE wa_sender_settings SET manual_enabled=true`;
 await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid) VALUES(1,${cairoDate()},'test','123456@g.us')`;
 f.wa.assertGroup=async()=>{throw Error('group_not_writable')};
 for(let i=0;i<4;i++){
  const s=createScheduler({sql:f.sql,wa:f.wa,env:{},...f.pipeline});await s.initialize();await s.tick();
  await f.sql`UPDATE wa_jobs SET retry_at=now()-interval '1 minute'`;
 }
 const [j]=await f.sql`SELECT status,preflight_failures,error FROM wa_jobs`;
 assert.equal(j.status,'failed');assert.equal(j.preflight_failures,3);assert.match(j.error,/غير قادر/);
 assert.equal((await f.sql`SELECT count(*)::int n FROM wa_attempts`)[0].n,3);
 assert.equal((await f.sql`SELECT count(*)::int n FROM wa_attempts WHERE network_started`)[0].n,0);
 assert.equal(f.counts().sends,0);
 const h=createSenderDashboard({dbFactory:()=>f.sql,authorize:async()=>true}),r=response();await h({method:'GET',headers:{}},r);
 assert.equal(r.data.groups[0].today_status,null);assert.equal(r.data.groups[0].last_error,j.error);
 }finally{await f.db.close();}
});

test('bulk selection saves flags and pauses atomically; stale mappings cannot transfer permission',async()=>{
 const f=await fixture();try{
 await f.sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('234567@g.us','second')`;
 await f.sql`INSERT INTO broker_groups(name,provider_group_id) VALUES('second','234567@g.us')`;
 const h=createSenderDashboard({dbFactory:()=>f.sql,authorize:async()=>true});
 const call=async groups=>{const r=response();await h({method:'POST',headers:{origin:'https://cairo-plaza-broker-automation.vercel.app'},body:{action:'groups',groups}},r);return r;};
 const groups=[{groupId:'1',jid:'123456@g.us',enabled:true,permitted:true,paused:true},{groupId:'2',jid:'234567@g.us',enabled:true,permitted:true,paused:false}];
 const saved=await call(groups);assert.equal(saved.statusCode,200);assert.equal(saved.data.updated,2);
 let rows=await f.sql`SELECT g.id,g.enabled,g.permission_verified_at,s.paused FROM broker_groups g JOIN broker_group_schedule_drafts s ON s.group_id=g.id ORDER BY g.id`;
 assert.equal(rows.length,2);assert.ok(rows.every(g=>g.enabled&&g.permission_verified_at));assert.equal(rows[0].paused,true);assert.equal(rows[1].paused,false);
 assert.equal((await f.sql`SELECT auto_enabled FROM wa_sender_settings`)[0].auto_enabled,false);
 assert.equal((await f.sql`SELECT count(*)::int n FROM wa_jobs`)[0].n,0);
 await f.sql`UPDATE broker_groups SET enabled=false,permission_verified_at=NULL`;
 const stale=await call([groups[0],{...groups[1],jid:'345678@g.us'}]);assert.equal(stale.statusCode,409);
 rows=await f.sql`SELECT enabled,permission_verified_at FROM broker_groups`;assert.ok(rows.every(g=>!g.enabled&&!g.permission_verified_at));
 assert.equal((await call([groups[0],groups[0]])).statusCode,400);
 assert.equal((await call([{...groups[0],permitted:false}])).statusCode,400);
 assert.equal((await call([])).statusCode,400);
 }finally{await f.db.close();}
});
