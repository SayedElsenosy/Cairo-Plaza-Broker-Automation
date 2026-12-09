import {activateNextScheduled} from '../../src/campaign-queue.mjs';
import {randomBytes} from 'node:crypto';
import {cairoDate,createOfferClient,prepareDaily,restoreCampaign} from '../../src/offer-client.mjs';
import {readDispatchCampaign,sameDispatch} from '../../src/dispatch-campaign.mjs';
import {composeAutomaticCaption,deliveryCaption} from '../../src/broker-caption.mjs';
import {allowed,cairoTime,gapMs} from './policy.mjs';

export async function dueJob(sql,at=new Date(),{enqueue=true}={}){
 const date=cairoDate(at),clock=cairoTime(at);
 if(enqueue)await sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid)
 SELECT g.id,${date}::date,'auto',g.provider_group_id FROM broker_groups g
 JOIN broker_group_schedule_drafts s ON s.group_id=g.id
 JOIN whatsapp_group_directory d ON d.jid=g.provider_group_id AND d.active
 CROSS JOIN wa_sender_settings w CROSS JOIN campaign_settings c
 WHERE w.id=1 AND c.id=1 AND w.auto_enabled AND g.enabled AND g.permission_verified_at IS NOT NULL
 AND NOT s.paused AND c.daily_time<=${clock}::time
 AND NOT EXISTS(SELECT 1 FROM campaign_recovery_requests recovery WHERE recovery.campaign_date=${date}::date AND recovery.state='applied')
 AND EXISTS(SELECT 1 FROM campaigns c JOIN campaign_queue q ON q.id=c.queue_id WHERE c.campaign_date=${date}::date AND c.status IN ('prepared','approved') AND q.status='activated' AND q.activated_date=c.campaign_date AND q.version=c.queue_version AND q.post=c.post AND q.unit_code=c.unit_code AND q.floor=c.floor AND q.payment_plan_id=c.payment_plan_id AND q.snapshot_hash=c.snapshot_hash AND q.summary_hash=c.summary_hash)
 ON CONFLICT(group_id,campaign_date) WHERE kind='auto' DO NOTHING`;
 const [job]=await sql`SELECT j.*,j.campaign_date::text FROM wa_jobs j
 JOIN broker_groups g ON g.id=j.group_id
 JOIN whatsapp_group_directory d ON d.jid=j.jid AND d.active
 LEFT JOIN broker_group_schedule_drafts s ON s.group_id=g.id
 CROSS JOIN wa_sender_settings w CROSS JOIN wa_link_state r CROSS JOIN campaign_settings c
 WHERE w.id=1 AND r.id=1 AND c.id=1 AND j.campaign_date=${date}::date
 AND j.status IN ('pending','retry') AND j.retry_at<=now() AND r.next_send_at<=now() AND r.connection_enabled AND r.session_ready
 AND g.enabled AND g.provider_group_id=j.jid AND g.permission_verified_at IS NOT NULL
 AND (SELECT count(*) FROM wa_attempts WHERE campaign_date=${date}::date AND network_started)<w.daily_limit
 AND ((j.kind='test' AND w.manual_enabled) OR (j.kind='auto' AND w.auto_enabled AND s.paused=false
 AND NOT EXISTS(SELECT 1 FROM campaign_recovery_requests recovery WHERE recovery.campaign_date=j.campaign_date AND recovery.state='applied' AND NOT (j.id=ANY(recovery.target_job_ids)))
 AND c.daily_time<=${clock}::time AND EXISTS(SELECT 1 FROM campaigns c JOIN campaign_queue q ON q.id=c.queue_id WHERE c.campaign_date=${date}::date AND c.status IN ('prepared','approved') AND q.status='activated' AND q.activated_date=c.campaign_date AND q.version=c.queue_version AND q.post=c.post AND q.unit_code=c.unit_code AND q.floor=c.floor AND q.payment_plan_id=c.payment_plan_id AND q.snapshot_hash=c.snapshot_hash AND q.summary_hash=c.summary_hash)))
 ORDER BY j.retry_at,j.id LIMIT 1`;
 return job;
}

// Sending failures are ambiguous: WhatsApp may have accepted the message before
// the connection failed. Only preflight failures get automatic 30-minute retries.
export async function deliver({job,preflight,reserve,send,finish,retry,uncertain}){
 let content;
 try{content=await preflight();}catch(e){return await retry(e)==='failed'?'failed':'retry';}
 const attempt=await reserve();if(!attempt)return 'deferred';
 try{const receipt=await send(content,attempt);if(!receipt?.key?.id)throw Error('No provider receipt');await finish(receipt.key.id,attempt);return 'sent';}
 catch{await uncertain(attempt);return 'uncertain';}
}
export function createScheduler({sql,wa,env,now=()=>new Date(),random=Math.random,guard=async()=>{},clientFactory=createOfferClient,prepare=prepareDaily,restore=restoreCampaign,prepareEnabled=true}){
 let busy=false,lastPrepareFail=0;
 const client=()=>clientFactory({baseUrl:env.OFFER_API_BASE_URL,token:env.OFFER_API_TOKEN});
 const configuration=async()=>{const [s]=await sql`SELECT w.*,c.daily_time::text,c.payment_plan_id FROM wa_sender_settings w CROSS JOIN campaign_settings c WHERE w.id=1 AND c.id=1`;return s;};
 async function initialize(){
  // Previous worker died before confirming the provider receipt: hold for review.
  await sql`UPDATE wa_jobs SET status='uncertain',error='interrupted_after_network_start',updated_at=now() WHERE status='sending'`;
  await sql`UPDATE wa_attempts SET status='uncertain',finished_at=now() WHERE status='sending'`;
  await sql`UPDATE wa_jobs SET status=CASE WHEN preflight_failures>=2 THEN 'failed' ELSE 'retry' END,
   preflight_failures=preflight_failures+1,retry_at=now()+interval '30 minutes',error='interrupted_preflight',updated_at=now() WHERE status='preparing'`;
 }
 async function tick(){
  if(busy)return;busy=true;
  try{
   const at=now(),date=cairoDate(at),clock=cairoTime(at),settings=await configuration();
   await sql`UPDATE wa_jobs SET status='expired',updated_at=now() WHERE campaign_date<${date}::date AND status IN ('pending','retry','preparing')`;
   if(prepareEnabled&&settings.auto_enabled&&clock>=settings.daily_time.slice(0,5)&&at.getTime()-lastPrepareFail>=15*60000){
    const result=await activateNextScheduled({sql,client:client(),date,now,prepare});
    if(result.status==='retry')lastPrepareFail=at.getTime();

   }
   // Cloud workers inspect durable eligibility before opening a WhatsApp socket.
   const job=await dueJob(sql,at);
   if(!wa.isLinked())return job;
   const commands=await sql`SELECT id FROM wa_commands WHERE done_at IS NULL AND kind='refresh-groups' ORDER BY id LIMIT 1`;
   if(commands.length){try{await wa.refreshGroups();await sql`UPDATE wa_commands SET done_at=now(),result='ok' WHERE id=${commands[0].id}`;}catch{await sql`UPDATE wa_commands SET done_at=now(),result='failed' WHERE id=${commands[0].id}`;}}
   if(!job)return;
   await sql`UPDATE wa_jobs SET status='preparing',updated_at=now() WHERE id=${job.id}`;
   let reviewed, outgoing;
   return await deliver({job,
    preflight:async()=>{
     await wa.assertGroup(job.jid);
     if(job.kind==='test')return null;
     reviewed=await readDispatchCampaign(date,sql);if(!reviewed)throw Error('Saved campaign identity mismatch');
     const content=await restore(client(),reviewed,date);
     if(content.post!==reviewed.post||content.code!==reviewed.code||content.floor!==reviewed.floor||content.snapshotHash!==reviewed.snapshotHash||content.summaryHash!==reviewed.summaryHash)throw Error('Saved campaign identity mismatch');
     outgoing=reviewed.automatic?{...content,caption:composeAutomaticCaption(content.snapshot)}:content;
     return outgoing;
    },
    reserve:()=>sql.transaction(async db=>{
     const [s]=await db`SELECT w.*,c.daily_time::text FROM wa_sender_settings w CROSS JOIN campaign_settings c WHERE w.id=1 AND c.id=1 FOR UPDATE OF w`;
     const [g]=await db`SELECT g.*,s.paused FROM broker_groups g LEFT JOIN broker_group_schedule_drafts s ON s.group_id=g.id WHERE g.id=${job.group_id}`;
     const [runtime]=await db`SELECT next_send_at,connection_enabled FROM wa_link_state WHERE id=1`;
     const [count]=await db`SELECT count(*)::int AS n FROM wa_attempts WHERE campaign_date=${date}::date AND network_started`;
     if(job.kind==='auto'&&!sameDispatch(reviewed,await readDispatchCampaign(date,db))){await db`UPDATE wa_jobs SET status='pending',error='campaign_identity_changed',updated_at=now() WHERE id=${job.id}`;return null;}
     if(!g||!runtime.connection_enabled||!allowed(s,g,job,now())||!wa.isLinked()||new Date(runtime.next_send_at)>now()||count.n>=s.daily_limit||(job.kind==='auto'&&s.daily_time.slice(0,5)>cairoTime(now()))){await db`UPDATE wa_jobs SET status='pending',updated_at=now() WHERE id=${job.id}`;return null;}
     const messageId=randomBytes(16).toString('hex').toUpperCase(),gap=gapMs(s,random);
     const [attempt]=await db`INSERT INTO wa_attempts(job_id,campaign_date,status,network_started,message_id) VALUES(${job.id},${date}::date,'sending',true,${messageId}) RETURNING id`;
     await db`UPDATE wa_jobs SET status='sending',message_id=${messageId},attempts=attempts+1,error=NULL,updated_at=now() WHERE id=${job.id}`;
     if(job.kind==='auto')await db`UPDATE wa_jobs SET campaign_queue_id=${reviewed.queueId}::bigint,campaign_version=${reviewed.queueVersion},
      campaign_post=${reviewed.post},sent_text=${deliveryCaption(outgoing)},campaign_unit_code=${reviewed.code},campaign_snapshot_hash=${reviewed.snapshotHash},campaign_summary_hash=${reviewed.summaryHash} WHERE id=${job.id}`;
     await db`UPDATE wa_link_state SET next_send_at=${new Date(now().getTime()+gap)} WHERE id=1`;
     return {...attempt,gap,messageId};
    }),
    send:async(content,a)=>{await guard();if(job.kind==='auto'&&!sameDispatch(reviewed,await readDispatchCampaign(date,sql)))throw Error('Saved campaign identity mismatch');return wa.send(job,content,a.messageId,async id=>{await sql`UPDATE wa_jobs SET message_id=${id||null},updated_at=now() WHERE id=${job.id}`;});},
    finish:(messageId,a)=>sql.transaction(async db=>{await db`UPDATE wa_jobs SET status='sent',message_id=${messageId},error=NULL,updated_at=now() WHERE id=${job.id}`;await db`UPDATE wa_attempts SET status='sent',message_id=${messageId},finished_at=now() WHERE id=${a.id}`;await db`UPDATE wa_link_state SET next_send_at=${new Date(now().getTime()+a.gap)} WHERE id=1`;}),
    retry:e=>sql.transaction(async db=>{
     const reason=preflightReason(e);
     const [r]=await db`UPDATE wa_jobs SET preflight_failures=preflight_failures+1,
      status=CASE WHEN preflight_failures>=2 THEN 'failed' ELSE 'retry' END,
      error=${reason},retry_at=now()+interval '30 minutes',updated_at=now() WHERE id=${job.id} RETURNING status`;
     await db`INSERT INTO wa_attempts(job_id,campaign_date,status) VALUES(${job.id},${date}::date,'preflight_failed')`;
     return r.status;
    }),
    uncertain:a=>sql.transaction(async db=>{await db`UPDATE wa_jobs SET status='uncertain',error='provider_result_unknown_do_not_resend',updated_at=now() WHERE id=${job.id}`;await db`UPDATE wa_attempts SET status='uncertain',finished_at=now() WHERE id=${a.id}`;await db`UPDATE wa_link_state SET next_send_at=${new Date(now().getTime()+a.gap)} WHERE id=1`;
     }),
   });
  }finally{busy=false;}
 }
 return {initialize,tick};
}
export function preflightReason(e){
 const message=e?.message;
 const known={
  whatsapp_disconnected:'واتساب غير متصل',
  group_not_writable:'الحساب غير قادر على النشر في الجروب',
  group_required:'المستلم ليس جروبًا',
  'No campaign':'لا توجد حملة مجهزة',
  'Saved campaign identity mismatch':'هوية الحملة لا تطابق الحملة المحفوظة؛ تم منع الإرسال',
  'Saved campaign changed':'تغيرت الوحدة أو الأسعار؛ تحتاج الحملة مراجعة',
  'Campaign cannot be reused':'الحملة غير صالحة لإعادة الاستخدام',
  'Configure secure offer service':'إعدادات خدمة الأوفرات غير مكتملة'
 };
 if(known[message])return known[message];
 if(/^Offer service rejected request: \d{3}$/.test(message||''))return 'خدمة الأوفرات رفضت الطلب ('+message.slice(-3)+')';
 return 'تعذر فحص صلاحية الجروب أو بيانات العرض وملف PDF';
}
