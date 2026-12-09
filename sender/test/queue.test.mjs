import test from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {readFile} from 'node:fs/promises';
import {createCampaignsHandler} from '../../api/campaigns.mjs';import {activateNextScheduled,validQueueMeta} from '../../src/campaign-queue.mjs';import {createDailyCampaign} from '../../src/campaign.mjs';import {fixture,demoUnits} from '../../src/fixture.mjs';
import {readDispatchCampaign} from '../../src/dispatch-campaign.mjs';
import {dueJob} from '../src/scheduler.mjs';
const date='2026-11-28',at=new Date(date+'T12:00:00Z');
function sqlFor(db){const sql=(p,...v)=>db.query(p.reduce((s,x,i)=>s+(i?'$'+i:'')+x,''),v).then(r=>r.rows);sql.transaction=fn=>db.transaction(tx=>fn(sqlFor(tx)));return sql;}
async function setup(){const db=new PGlite();await db.exec("CREATE ROLE broker_local_sender");for(const file of ['001_initial.sql','004_payment_plan.sql','006_campaign_identity.sql','007_group_schedule_drafts.sql','008_local_sender.sql','009_copy_engine.sql','010_cloudflare_copy_engine.sql','011_campaign_queue.sql','016_campaign_dispatch_identity.sql','018_whatsapp_sent_text.sql','019_campaign_recovery.sql'])await db.exec(await readFile(new URL('../../db/'+file,import.meta.url),'utf8'));const sql=sqlFor(db);await sql`UPDATE campaign_settings SET daily_time='00:00'`;return {db,sql};}
const preview=()=>({...createDailyCampaign(fixture,date,demoUnits),messageDraft:{template:'reviewed AI post',factsHash:'verified'},pdf:Buffer.from('%PDF-1.7')});
function response(){return {statusCode:200,setHeader(){},status(n){this.statusCode=n;return this;},json(data){this.data=data;return this;}};}
function api(f,prepare){const h=createCampaignsHandler({dbFactory:()=>f.sql,authorize:async()=>true,identity:()=> 'test-identity',clientFactory:()=>({}),prepare,today:()=>date});return async(action,data={},origin='https://cairo-plaza-broker-automation.vercel.app')=>{const res=response();await h({method:'POST',headers:{origin},body:{action,...data}},res);return res;};}
async function seed(f,{name='saved',start=date,c=preview()}={}){return (await f.sql`INSERT INTO campaign_queue(name,start_date,status,unit_code,floor,payment_plan_id,snapshot,snapshot_hash,summary_hash,message_draft,post,generated_on,next_attempt_at) VALUES(${name},${start}::date,'scheduled',${c.code},${c.floor},${c.snapshot.plan.id},${JSON.stringify(c.snapshot)}::jsonb,${c.snapshotHash},${c.summaryHash},${JSON.stringify(c.messageDraft)}::jsonb,${c.post},${date}::date,'2020-01-01') RETURNING *,id::text`)[0];}
test('future campaign create, verified preview, provider-independent save and durable reopen',async()=>{
 const f=await setup();try{const denied=createCampaignsHandler({dbFactory:()=>f.sql,authorize:async()=>false,today:()=>date}),res=response();await denied({method:'GET',headers:{}},res);assert.equal(res.statusCode,401);let calls=0;const call=api(f,async(client,opts)=>{calls++;assert.equal(opts.date,date);return preview();});
 assert.equal(validQueueMeta('test','2026-02-30',date),false);assert.equal((await call('create',{name:'future',startDate:'2026-11-27'})).statusCode,400);
 assert.equal((await call('create',{name:'future',startDate:'2026-12-01'},'https://evil.invalid')).statusCode,403);
 const q=(await call('create',{name:'future',startDate:'2026-12-01'})).data.item;
 assert.equal((await call('save',{id:q.id,version:q.version,name:'future',startDate:'2026-12-01'})).statusCode,409);assert.equal(calls,0);
 const generated=await call('generate',{id:q.id,version:q.version,name:'future',startDate:'2026-12-01'});assert.equal(generated.statusCode,200);assert.ok(generated.data.pdf);assert.equal(generated.data.item.generated_on,date);
 const offline=api(f,async()=>{throw Error('must not contact offer service while saving')});const saved=await offline('save',{id:q.id,version:generated.data.item.version,name:'future',startDate:'2026-12-01'});assert.equal(saved.statusCode,200);assert.equal(saved.data.item.status,'scheduled');assert.equal(calls,1);
 assert.equal((await offline('open',{id:q.id})).data.item.post,preview().post);assert.equal((await f.sql`SELECT count(*)::int n FROM campaigns`)[0].n,0);
 assert.equal((await call('save',{id:q.id,version:generated.data.item.version,name:'future',startDate:'2026-12-01'})).statusCode,409);
 }finally{await f.db.close();}
});
test('generation error does not erase stored preview; stale tab cannot replace it',async()=>{
 const f=await setup();try{const call=api(f,async()=>preview()),q=(await call('create',{name:'draft',startDate:date})).data.item;const g=(await call('generate',{id:q.id,version:0,name:'draft',startDate:date})).data.item;
 const failing=api(f,async()=>{throw Error('provider 503')});assert.equal((await failing('generate',{id:q.id,version:g.version,name:'draft',startDate:date})).statusCode,503);
 const after=(await call('open',{id:q.id})).data.item;assert.equal(after.post,g.post);assert.equal(after.version,g.version);
 assert.equal((await call('generate',{id:q.id,version:0,name:'draft',startDate:date})).statusCode,409);
 }finally{await f.db.close();}
});
test('future and unsaved campaigns never activate; queue order, same-day idempotency and no overdue carryover',async()=>{
 const f=await setup();try{await f.sql`UPDATE wa_sender_settings SET auto_enabled=true`;let calls=0;
 await f.sql`INSERT INTO campaign_queue(name,start_date) VALUES('unsaved',${date}::date)`;const first=await seed(f,{start:'2026-11-29'}),second=await seed(f,{name:'second',start:'2026-11-29'});
 const run=(day)=>activateNextScheduled({sql:f.sql,client:{},date:day,now:()=>new Date(day+'T12:00:00Z'),prepare:async(c,opts)=>{calls++;assert.ok(opts.selection);assert.ok(opts.draft);return {...preview(),date:opts.date};}});
 assert.equal((await run(date)).status,'empty');assert.equal(calls,0);
 assert.equal((await run('2026-11-29')).status,'activated');assert.equal(calls,1);assert.equal((await f.sql`SELECT queue_id::text FROM campaigns WHERE campaign_date='2026-11-29'`)[0].queue_id,first.id);
 assert.equal((await run('2026-11-29')).status,'already_prepared');assert.equal(calls,1);
 assert.equal((await run('2026-11-30')).status,'empty');assert.equal(calls,1);assert.equal((await f.sql`SELECT status FROM campaign_queue WHERE id=${second.id}`)[0].status,'scheduled');
 }finally{await f.db.close();}
});
test('master switch, reviewed terms changes, provider retry and disabled-during-preflight protect dispatch',async()=>{
 const f=await setup();try{const q=await seed(f);let calls=0;const run=(prepare)=>activateNextScheduled({sql:f.sql,client:{},date,now:()=>at,prepare});
 assert.equal((await run(async()=>{calls++;return preview();})).status,'not_due');assert.equal(calls,0);
 await f.sql`UPDATE wa_sender_settings SET auto_enabled=true`;await f.sql`UPDATE campaign_settings SET daily_time='23:59'`;assert.equal((await run(async()=>{calls++;return preview();})).status,'not_due');assert.equal(calls,0);await f.sql`UPDATE campaign_settings SET daily_time='00:00'`;assert.equal((await run(async()=>{throw Error('Offer service rejected request: 503')})).status,'retry');assert.equal((await f.sql`SELECT status FROM campaign_queue WHERE id=${q.id}`)[0].status,'scheduled');
 assert.equal((await run(async()=>{throw Error('must wait')})).status,'retry_wait');await f.sql`UPDATE campaign_queue SET next_attempt_at='2020-01-01'`;
 assert.equal((await run(async()=>{throw Error('AI message facts changed')})).status,'needs_review');assert.equal((await f.sql`SELECT count(*)::int n FROM campaigns`)[0].n,0);
 await seed(f,{name:'next'});assert.equal((await run(async()=>{await f.sql`UPDATE wa_sender_settings SET auto_enabled=false`;return preview();})).status,'deferred');assert.equal((await f.sql`SELECT count(*)::int n FROM campaigns`)[0].n,0);
 }finally{await f.db.close();}
});
test('legacy random daily row can never dispatch; exact-date saved campaign wins and historical content stays frozen',async()=>{
 const f=await setup();try{
  await f.sql`UPDATE wa_sender_settings SET auto_enabled=true`;
  const old=preview(),current={...preview(),post:'reviewed exact-date campaign'};
  await seed(f,{name:'overdue',start:'2026-11-27',c:{...preview(),post:'overdue campaign'}});
  const chosen=await seed(f,{name:'today',c:current});
  await f.sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,summary_hash,payment_plan_id,post) VALUES(${date},${old.code},${old.floor},${old.snapshotHash},${old.summaryHash},${old.snapshot.plan.id},'legacy random post')`;
  assert.equal(await readDispatchCampaign(date,f.sql),null);
  assert.equal((await activateNextScheduled({sql:f.sql,client:{},date,now:()=>at,prepare:async()=>{throw Error('must not replace silently');}})).status,'campaign_identity_conflict');
  await f.sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES('test','123456@g.us',now(),true)`;
  await f.sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('123456@g.us','test')`;
  await f.sql`INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) VALUES(1,'00:00',false)`;
  await f.sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid,status) VALUES(1,${date},'auto','123456@g.us','sent')`;
  await f.db.exec(await readFile(new URL('../../db/014_connection_controls.sql',import.meta.url),'utf8'));
  await f.db.exec(await readFile(new URL('../../db/016_campaign_dispatch_identity.sql',import.meta.url),'utf8'));
  await f.sql`UPDATE wa_link_state SET session_ready=true`;
  assert.equal(await dueJob(f.sql,at),undefined);
  await f.sql`UPDATE campaigns SET status='stale' WHERE campaign_date=${date}`;
  await f.sql`UPDATE wa_sender_settings SET auto_enabled=false`;
  assert.equal((await activateNextScheduled({sql:f.sql,client:{},date,now:()=>at,allowPaused:true,prepare:async()=>current})).status,'activated');
  const active=await readDispatchCampaign(date,f.sql);assert.equal(active.queueId,chosen.id);assert.equal(active.post,current.post);
  assert.equal((await f.sql`SELECT campaign_post FROM wa_jobs WHERE status='sent'`)[0].campaign_post,'legacy random post');
  assert.equal((await f.sql`SELECT auto_enabled FROM wa_sender_settings`)[0].auto_enabled,false);
 }finally{await f.db.close();}
});
