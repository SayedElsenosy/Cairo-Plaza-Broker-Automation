import {cairoDate,prepareDaily} from './offer-client.mjs';
import {recentHistory,savePrepared,readCampaign} from './db.mjs';
import {readDispatchCampaign} from './dispatch-campaign.mjs';
const clock=d=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);
export function validQueueMeta(name,date,today=cairoDate()){
 return typeof name==='string'&&name.trim().length>0&&name.trim().length<=120&&!/[\p{Cc}\p{Cf}]/u.test(name)&&typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&date>=today;
}
export async function activateNextScheduled({sql,client,date=cairoDate(),now=()=>new Date(),prepare=prepareDaily,allowPaused=false}){
 const [initial]=await sql`SELECT w.auto_enabled,c.daily_time::text FROM wa_sender_settings w CROSS JOIN campaign_settings c WHERE w.id=1 AND c.id=1`;
 if(!initial||(!allowPaused&&!initial.auto_enabled)||cairoDate(now())!==date||clock(now())<initial.daily_time.slice(0,5))return {status:'not_due'};
 if(await readDispatchCampaign(date,sql))return {status:'already_prepared'};
 const existing=await readCampaign(date,sql);
 if(existing&&existing.status!=='stale')return {status:'campaign_identity_conflict'};
 const [q]=await sql`SELECT q.*,q.id::text,q.start_date::text FROM campaign_queue q WHERE q.status='scheduled' AND q.start_date<=${date}::date ORDER BY (q.start_date=${date}::date) DESC,q.start_date,q.id LIMIT 1`;
 if(!q)return {status:'empty'};
 if(new Date(q.next_attempt_at)>now())return {status:'retry_wait'};
 try{
  const c=await prepare(client,{date,history:await recentHistory(sql),selection:{code:q.unit_code,floor:q.floor},draft:q.message_draft});
  if(c.post!==q.post||c.snapshotHash!==q.snapshot_hash||c.summaryHash!==q.summary_hash)throw Error('Reviewed message changed');
  return await sql.transaction(async db=>{
   const [current]=await db`SELECT * FROM campaign_queue WHERE id=${q.id}::bigint FOR UPDATE`;
   const [settings]=await db`SELECT w.auto_enabled,c.daily_time::text FROM wa_sender_settings w CROSS JOIN campaign_settings c WHERE w.id=1 AND c.id=1 FOR UPDATE OF w`;
   if(current.status!=='scheduled'||current.version!==q.version||(!allowPaused&&!settings.auto_enabled)||cairoDate(now())!==date||clock(now())<settings.daily_time.slice(0,5))return {status:'deferred'};
   const saved=await savePrepared({...c,queueId:q.id,queueVersion:q.version+1},db);if(!saved.created)return {status:'campaign_identity_conflict'};
   await db`UPDATE campaign_queue SET status='activated',activated_date=${date}::date,issue=NULL,version=version+1,updated_at=now() WHERE id=${q.id}::bigint`;
   return {status:'activated',id:q.id};
  });
 }catch(error){
  const changed=/AI message facts changed|Selected unit unavailable|No non-repeated available units|Reviewed message changed|Invalid full AI message|AI message does not match verified facts/.test(String(error.message));
  if(changed)await sql`UPDATE campaign_queue SET status='needs_review',issue='unit_or_terms_changed',version=version+1,updated_at=now() WHERE id=${q.id}::bigint AND version=${q.version} AND status='scheduled'`;
  else await sql`UPDATE campaign_queue SET issue='source_unavailable',next_attempt_at=now()+interval '15 minutes',updated_at=now() WHERE id=${q.id}::bigint AND version=${q.version} AND status='scheduled'`;
  return {status:changed?'needs_review':'retry'};
 }
}
