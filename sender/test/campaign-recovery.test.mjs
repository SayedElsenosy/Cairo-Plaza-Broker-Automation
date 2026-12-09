import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {saveAutomaticDaily} from '../../src/automatic-daily.mjs';
import {cairoDate} from '../../src/offer-client.mjs';
import {dueJob} from '../src/scheduler.mjs';
import {recoverApprovedCampaign} from '../src/campaign-recovery.mjs';

test('a verified replacement only requeues the expressly armed no-attempt cohort',async()=>{
 const pg=new PGlite();
 try{
  await pg.exec('CREATE ROLE broker_local_sender; CREATE ROLE broker_runtime;');
  for(const f of ['001_initial','004_payment_plan','006_campaign_identity','007_group_schedule_drafts','008_local_sender',
   '009_copy_engine','010_cloudflare_copy_engine','011_campaign_queue','012_cloud_sender','013_sender_safety','014_connection_controls',
   '015_delivery_reports','016_campaign_dispatch_identity','017_sender_queue_activation','018_whatsapp_sent_text','019_campaign_recovery']){
    await pg.exec(await readFile(new URL('../../db/'+f+'.sql',import.meta.url),'utf8'));
  }
  const tag=db=>Object.assign((p,...a)=>db.query(p.reduce((s,x,i)=>s+(i?'$'+i:'')+x,''),a).then(r=>r.rows),
   {transaction:fn=>db.transaction(tx=>fn(tag(tx)))});
  const sql=tag(pg), date=cairoDate();
  await sql`UPDATE wa_sender_settings SET auto_enabled=true`;
  await sql`UPDATE campaign_settings SET generation_enabled=true,daily_time='00:00'`;
  await sql`UPDATE wa_link_state SET session_ready=true,connection_enabled=true,next_send_at=now()-interval '1 hour'`;
  const pdf=Buffer.from('%PDF-1.7 synthetic test');
  const offer=(code,hash)=>({date,pdf,code,floor:'Ground',post:'verified '+code,snapshotHash:hash.repeat(64),summaryHash:hash.repeat(64),
   snapshot:{project:'nasa',projectName:'Nasa',code,floor:'Ground',plan:{id:'plan'}}});
  assert.equal((await saveAutomaticDaily(offer('ORIGINAL','a'),sql)).status,'activated');
  const [old]=await sql`SELECT queue_id::text FROM campaigns WHERE campaign_date=${date}`;
  const jobs={};
  for(const [i,status,armed,receipted] of [[1,'sent',true,true],[2,'retry',true,false],[3,'pending',true,true],[4,'pending',false,false],[5,null,false,false],[6,'failed',true,false]]){
    const jid='99000'+i+'@g.us';
    const [g]=await sql`INSERT INTO broker_groups(name,provider_group_id,permission_verified_at,enabled) VALUES(${jid},${jid},now(),true) RETURNING id`;
    await sql`INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) VALUES(${g.id},'00:00',false)`;
    await sql`INSERT INTO whatsapp_group_directory(jid,subject) VALUES(${jid},${jid})`;
    if(!status)continue;
    const [j]=await sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid,status,message_id) VALUES
      (${g.id},${date},'auto',${jid},${status},${status==='sent'?'confirmed-receipt':null}) RETURNING id::text`;
    jobs[i]={...j,armed};
    if(receipted)await sql`INSERT INTO wa_attempts(job_id,campaign_date,status,network_started,message_id)
      VALUES(${j.id},${date},'sent',true,'prior-network-attempt')`;
  }
  await sql`INSERT INTO campaign_recovery_requests(campaign_date,original_queue_id,original_snapshot_hash,target_job_ids)
      VALUES(${date},${old.queue_id},${'a'.repeat(64)},${Object.values(jobs).filter(x=>x.armed).map(x=>x.id)}::bigint[])`;
  const prep=async({history,project})=>{assert.equal(project.id,'nasa');assert(history.some(x=>x.code==='ORIGINAL'));return offer('FRESH','b');};
  const verify=async(_client,saved)=>{if(saved.code==='ORIGINAL')throw Object.assign(new Error('409'),{providerStatus:409});assert.equal(saved.code,'FRESH');return {pdf};};
  const run=extra=>recoverApprovedCampaign({sql,clientFactory:()=>({}),verify,prepare:prep,...extra});
  assert.equal(await run({verify:async()=>{throw Object.assign(new Error('401'),{providerStatus:401});}}),'source_unavailable');
  assert.equal((await sql`SELECT count(*)::int AS n FROM campaign_queue`)[0].n,1);
  await sql`UPDATE campaign_recovery_requests SET next_attempt_at=now()`;
  assert.equal(await run({}),'verified_replacement');
  assert.equal(await run({}),'idle');
  const [r]=await sql`SELECT state,affected_jobs,target_job_ids FROM campaign_recovery_requests`;
  assert.equal(r.state,'applied');assert.equal(r.affected_jobs,2);
  assert.deepEqual(r.target_job_ids.map(String).sort(),[jobs[2].id,jobs[6].id].sort());
  assert.equal((await sql`SELECT count(*)::int AS n FROM wa_attempts`)[0].n,2);
  assert.equal((await sql`SELECT status FROM wa_jobs WHERE id=${jobs[1].id}`)[0].status,'sent');
  assert([jobs[2].id,jobs[6].id].includes(String((await dueJob(sql)).id)));
  assert.equal((await sql`SELECT count(*)::int AS n FROM wa_jobs`)[0].n,5); // no newly enabled group added
  assert.equal((await sql`SELECT unit_code FROM campaigns WHERE campaign_date=${date}`)[0].unit_code,'FRESH');
 }finally{await pg.close();}
});
