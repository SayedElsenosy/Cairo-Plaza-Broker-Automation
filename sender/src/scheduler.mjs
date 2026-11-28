import {campaignCopy} from '../../src/ai-copy.mjs';
import {randomBytes} from 'node:crypto';
import {cairoDate,createOfferClient,prepareDaily,restoreCampaign} from '../../src/offer-client.mjs';
import {recentHistory,savePrepared,readCampaign} from '../../src/db.mjs';
import {allowed,cairoTime,gapMs} from './policy.mjs';

// Sending failures are ambiguous: WhatsApp may have accepted the message before
// the connection failed. Only preflight failures get automatic 30-minute retries.
export async function deliver({job,preflight,reserve,send,finish,retry,uncertain}){
 let content;
 try{content=await preflight();}catch{await retry();return 'retry';}
 const attempt=await reserve();if(!attempt)return 'deferred';
 try{const receipt=await send(content,attempt);if(!receipt?.key?.id)throw Error('No provider receipt');await finish(receipt.key.id,attempt);return 'sent';}
 catch{await uncertain(attempt);return 'uncertain';}
}
export function createScheduler({sql,wa,env,now=()=>new Date(),random=Math.random,guard=async()=>{},clientFactory=createOfferClient,prepare=prepareDaily,restore=restoreCampaign,copyFactory=campaignCopy}){
 let busy=false,lastPrepareFail=0;
 const client=()=>clientFactory({baseUrl:env.OFFER_API_BASE_URL,token:env.OFFER_API_TOKEN});
 const configuration=async()=>{const [s]=await sql`SELECT w.*,c.daily_time::text,c.payment_plan_id FROM wa_sender_settings w CROSS JOIN campaign_settings c WHERE w.id=1 AND c.id=1`;return s;};
 async function initialize(){
  // Previous worker died before confirming the provider receipt: hold for review.
  await sql`UPDATE wa_jobs SET status='uncertain',error='interrupted_after_network_start',updated_at=now() WHERE status='sending'`;
  await sql`UPDATE wa_attempts SET status='uncertain',finished_at=now() WHERE status='sending'`;
  await sql`UPDATE wa_jobs SET status='retry',retry_at=now()+interval '30 minutes',error='interrupted_preflight',updated_at=now() WHERE status='preparing'`;
 }
 async function tick(){
  if(busy)return;busy=true;
  try{
   const at=now(),date=cairoDate(at),clock=cairoTime(at),settings=await configuration();
   await sql`UPDATE wa_jobs SET status='expired',updated_at=now() WHERE campaign_date<${date}::date AND status IN ('pending','retry','preparing')`;
   if(settings.auto_enabled&&clock>=settings.daily_time.slice(0,5)&&at.getTime()-lastPrepareFail>=15*60000){
    if(!await readCampaign(date,sql))try{
     const history=await recentHistory(sql),source=client(),copy=await copyFactory(date,{env,client:source}),c=await prepare(source,{date,history,copy:copy.copy});
     await sql`UPDATE wa_link_state SET copy_engine=${copy.engine},copy_detail=${copy.reason},copy_checked_at=now() WHERE id=1`;
     // Preserve the shared selection pipeline, but never auto-publish its fallback
     // if every remaining unit was already used in the last 30 days.
     if(history.some(h=>h.code===c.code&&h.floor===c.floor&&h.date<date&&Date.parse(date)-Date.parse(h.date)<30*86400000))throw Error('No non-repeated candidate');
     const fresh=await configuration();if(fresh.auto_enabled&&cairoDate(now())===date)await savePrepared(c,sql);
    }catch{lastPrepareFail=at.getTime();console.error('campaign_preparation_failed');}
   }
   if(!wa.isLinked())return;
   const commands=await sql`SELECT id FROM wa_commands WHERE done_at IS NULL ORDER BY id LIMIT 1`;
   if(commands.length){try{await wa.refreshGroups();await sql`UPDATE wa_commands SET done_at=now(),result='ok' WHERE id=${commands[0].id}`;}catch{await sql`UPDATE wa_commands SET done_at=now(),result='failed' WHERE id=${commands[0].id}`;}}
   if(settings.auto_enabled)await sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid)
    SELECT g.id,${date}::date,'auto',g.provider_group_id FROM broker_groups g
    JOIN broker_group_schedule_drafts s ON s.group_id=g.id
    JOIN whatsapp_group_directory d ON d.jid=g.provider_group_id AND d.active CROSS JOIN campaign_settings c
    WHERE c.id=1 AND g.enabled AND g.permission_verified_at IS NOT NULL AND NOT s.paused AND c.daily_time<=${clock}::time
    ON CONFLICT(group_id,campaign_date) WHERE kind='auto' DO NOTHING`;
   const [job]=await sql`SELECT j.*,j.campaign_date::text FROM wa_jobs j JOIN broker_groups g ON g.id=j.group_id
    LEFT JOIN broker_group_schedule_drafts s ON s.group_id=g.id CROSS JOIN wa_sender_settings w CROSS JOIN wa_link_state r CROSS JOIN campaign_settings c
    WHERE w.id=1 AND r.id=1 AND c.id=1 AND j.campaign_date=${date}::date AND j.status IN ('pending','retry') AND j.retry_at<=now()
    AND r.next_send_at<=now() AND g.enabled AND g.provider_group_id=j.jid AND g.permission_verified_at IS NOT NULL
    AND ((j.kind='test' AND w.manual_enabled) OR (j.kind='auto' AND w.auto_enabled AND s.paused=false AND c.daily_time<=${clock}::time))
    ORDER BY j.retry_at,j.id LIMIT 1`;
   if(!job)return;
   await sql`UPDATE wa_jobs SET status='preparing',updated_at=now() WHERE id=${job.id}`;
   return await deliver({job,
    preflight:async()=>{
     await wa.assertGroup(job.jid);
     if(job.kind==='test')return null;
     const saved=await readCampaign(date,sql);if(!saved)throw Error('No campaign');
     return restore(client(),saved,date);
    },
    reserve:()=>sql.transaction(async db=>{
     const [s]=await db`SELECT w.*,c.daily_time::text FROM wa_sender_settings w CROSS JOIN campaign_settings c WHERE w.id=1 AND c.id=1 FOR UPDATE OF w`;
     const [g]=await db`SELECT g.*,s.paused FROM broker_groups g LEFT JOIN broker_group_schedule_drafts s ON s.group_id=g.id WHERE g.id=${job.group_id}`;
     const [runtime]=await db`SELECT next_send_at FROM wa_link_state WHERE id=1`;
     const [count]=await db`SELECT count(*)::int AS n FROM wa_attempts WHERE campaign_date=${date}::date AND network_started`;
     if(!g||!allowed(s,g,job,now())||!wa.isLinked()||new Date(runtime.next_send_at)>now()||count.n>=s.daily_limit||(job.kind==='auto'&&s.daily_time.slice(0,5)>cairoTime(now()))){await db`UPDATE wa_jobs SET status='pending',updated_at=now() WHERE id=${job.id}`;return null;}
     const messageId=randomBytes(16).toString('hex').toUpperCase(),gap=gapMs(s,random);
     const [attempt]=await db`INSERT INTO wa_attempts(job_id,campaign_date,status,network_started,message_id) VALUES(${job.id},${date}::date,'sending',true,${messageId}) RETURNING id`;
     await db`UPDATE wa_jobs SET status='sending',message_id=${messageId},attempts=attempts+1,error=NULL,updated_at=now() WHERE id=${job.id}`;
     await db`UPDATE wa_link_state SET next_send_at=${new Date(now().getTime()+gap)} WHERE id=1`;
     return {...attempt,gap,messageId};
    }),
    send:async(content,a)=>{await guard();return wa.send(job,content,a.messageId,async id=>{await sql`UPDATE wa_jobs SET message_id=${id||null},updated_at=now() WHERE id=${job.id}`;});},
    finish:(messageId,a)=>sql.transaction(async db=>{await db`UPDATE wa_jobs SET status='sent',message_id=${messageId},error=NULL,updated_at=now() WHERE id=${job.id}`;await db`UPDATE wa_attempts SET status='sent',message_id=${messageId},finished_at=now() WHERE id=${a.id}`;await db`UPDATE wa_link_state SET next_send_at=${new Date(now().getTime()+a.gap)} WHERE id=1`;}),
    retry:()=>sql.transaction(async db=>{await db`UPDATE wa_jobs SET status='retry',error='preflight_failed',retry_at=now()+interval '30 minutes',updated_at=now() WHERE id=${job.id}`;await db`INSERT INTO wa_attempts(job_id,campaign_date,status) VALUES(${job.id},${date}::date,'preflight_failed')`;}),
    uncertain:a=>sql.transaction(async db=>{await db`UPDATE wa_jobs SET status='uncertain',error='provider_result_unknown_do_not_resend',updated_at=now() WHERE id=${job.id}`;await db`UPDATE wa_attempts SET status='uncertain',finished_at=now() WHERE id=${a.id}`;await db`UPDATE wa_link_state SET next_send_at=${new Date(now().getTime()+a.gap)} WHERE id=1`;
     }),
   });
  }finally{busy=false;}
 }
 return {initialize,tick};
}
