import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {runPrepareJob} from '../../src/prepare-job.mjs';
import {previouslyOffered} from '../../src/automatic-daily.mjs';
import {readDispatchCampaign} from '../../src/dispatch-campaign.mjs';
import {cairoDate,restoreCampaign} from '../../src/offer-client.mjs';
import {dueJob} from '../src/scheduler.mjs';

const current=new Date();
const date=cairoDate(current);
const previous=cairoDate(new Date(+current-86400000*400));
const unit=code=>({project:'cairo-plaza',status:'AVAILABLE',code,revision:'1',floor:'ground',type:'shop',
 area:60,pricePerMeterMinor:10000000,totalMinor:600000000,
 plan:{id:'plan',payments:[{kind:'down_payment',amountMinor:60000000,dueDate:date},{kind:'installment',amountMinor:540000000,dueDate:'2030-01-01'}]}});
const fakePdf=c=>({snapshotHash:c.snapshotHash,contentType:'application/pdf',bytes:Buffer.from('%PDF-1.7 synthetic')});
test('scheduled entry point creates one verified campaign, excludes old sends and waits for the general time',async()=>{
 const pg=new PGlite();
 try{
  await pg.exec('CREATE ROLE broker_local_sender; CREATE ROLE broker_runtime;');
  for(const name of ['001_initial','004_payment_plan','006_campaign_identity','007_group_schedule_drafts','008_local_sender','009_copy_engine','010_cloudflare_copy_engine','011_campaign_queue','012_cloud_sender','013_sender_safety','014_connection_controls','016_campaign_dispatch_identity','018_whatsapp_sent_text','019_campaign_recovery'])
   await pg.exec(await readFile(new URL('../../db/'+name+'.sql',import.meta.url),'utf8'));
  const sql=(strings,...values)=>pg.query(strings.reduce((q,s,i)=>q+(i?'$'+i:'')+s,''),values).then(r=>r.rows);
  await sql`UPDATE campaign_settings SET generation_enabled=true,daily_time='23:00'`;
  await sql`UPDATE wa_sender_settings SET auto_enabled=true`;
  await sql`UPDATE wa_link_state SET session_ready=true, next_send_at=now()-interval '1 day'`;
  const [g]=await sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled)
   VALUES('permitted synthetic group','123456@g.us',now(),true) RETURNING id`;
  const [off]=await sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled)
   VALUES('paused synthetic group','234567@g.us',now(),true) RETURNING id`;
  await sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES('123456@g.us','permitted'),('234567@g.us','paused')`;
  await sql`INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) VALUES(${g.id},'23:50',false),(${off.id},'00:00',true)`;
  await sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,post) VALUES(${previous},'OLD','ground',repeat('a',64),'old')`;
  await sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid,status,message_id) VALUES(${g.id},${previous},'auto','123456@g.us','sent','synthetic-old-receipt')`;
  assert.deepEqual(await previouslyOffered(date,sql),[{code:'OLD',floor:'ground',date:previous,project:'cairo-plaza'}]);
  // Simulate 22:10 Cairo on the same day regardless of DST.
  const slot=new Date(date+'T20:10:00Z');
  const zoneHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',hourCycle:'h23'}).format(slot);
  if(zoneHour==='23')slot.setUTCHours(slot.getUTCHours()-1);
  const after=new Date(+slot+65*60_000);
  let newStock=false;
  const client={inventory:async()=>[unit('OLD'),unit('NEW'),...(newStock?[unit('OTHER')]:[])],
   message:async()=>{throw Error('mock AI unavailable')},pdf:async c=>fakePdf(c)};
  const run=factory=>runPrepareJob({now:slot,scheduled:true,env:{BROKER_DAILY_START_DATE:date},sql,clientFactory:factory});
  assert.equal((await run(()=>({...client,inventory:async()=>[unit('OLD')]}))).status,'no_eligible_unit');
  assert.equal((await sql`SELECT count(*)::int AS n FROM campaign_queue WHERE start_date=${date}::date`)[0].n,0);
  const concurrent=await Promise.all([run(()=>client),run(()=>client)]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),['activated','already_prepared']);
  let result;
  let saved=await readDispatchCampaign(date,sql);
  assert.equal(saved.automatic,true);
  assert.equal(saved.code,'NEW');
  assert.match(saved.post,/NEW/);
  newStock=true;
  assert.equal((await restoreCampaign(client,saved,date)).post,saved.post);
  await assert.rejects(restoreCampaign({...client,inventory:async()=>[unit('OLD')]},saved,date),/Saved campaign changed/);
  result=await runPrepareJob({now:slot,scheduled:true,env:{BROKER_DAILY_START_DATE:date},sql,clientFactory:()=>client});
  assert.equal(result.status,'already_prepared');
  assert.equal((await sql`SELECT count(*)::int AS n FROM campaign_queue WHERE start_date=${date}::date`)[0].n,1);
  assert.equal(await dueJob(sql,slot),undefined);
  assert.equal(await dueJob(sql,after,{enqueue:false}),undefined);
  assert.equal((await sql`SELECT count(*)::int AS n FROM wa_jobs WHERE campaign_date=${date}::date`)[0].n,0);
  assert.equal((await dueJob(sql,after)).jid,'123456@g.us'); // per-group 23:50 is ignored
  await dueJob(sql,after);
  assert.equal((await sql`SELECT count(*)::int AS n FROM wa_jobs WHERE campaign_date=${date}::date`)[0].n,1);
  assert.equal((await sql`SELECT count(*)::int AS n FROM wa_attempts`)[0].n,0);
 }finally{await pg.close();}
});
