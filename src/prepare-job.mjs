import {timingSafeEqual} from 'node:crypto';
import {database,recentHistory,savePrepared} from './db.mjs';
import {cairoDate,createOfferClient,prepareDaily} from './offer-client.mjs';
import {prepareAutomaticDaily,preparationWindow} from './automatic-daily.mjs';

export function jobAuthorized(header,secret){
 if(typeof secret!=='string'||secret.length<32||typeof header!=='string')return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function cairoClock(now){return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);}
export async function runPrepareJob({sql=database(),env=process.env,now=new Date(),scheduled=false,oidcToken,clientFactory=createOfferClient,prepare=prepareDaily,history=recentHistory,save=savePrepared,automatic=prepareAutomaticDaily}={}){
 const date=cairoDate(now);
 const [settings]=await sql`SELECT generation_enabled,payment_plan_id,daily_time::text AS daily_time FROM campaign_settings WHERE id=1`;
 if(!settings?.generation_enabled)return {status:'disabled',date};
 if(scheduled){
  if(!settings.daily_time||!preparationWindow(cairoClock(now),settings.daily_time))return {status:'not_due',date};
  const [reviewed]=await sql`SELECT 1 FROM campaign_queue WHERE start_date=${date}::date AND status='scheduled' LIMIT 1`;
  if(reviewed)return {status:'waiting_reviewed_campaign',date}; // The sender handles explicit overrides.
  // A production setting makes rollout explicit and prevents an unexpected same-day send.
  if(!/^\d{4}-\d{2}-\d{2}$/.test(env.BROKER_DAILY_START_DATE??'')||date<env.BROKER_DAILY_START_DATE)
   return {status:'automatic_not_started',date};
  const client=clientFactory({baseUrl:env.OFFER_API_BASE_URL,token:oidcToken??env.OFFER_API_TOKEN});
  const multi=/^\d{4}-\d{2}-\d{2}$/.test(env.BROKER_MULTIPROJECT_START_DATE??'')&&date>=env.BROKER_MULTIPROJECT_START_DATE;
  return {...await automatic({sql,client,date,prepare,multi}),date};
 }
 const exists=await sql`SELECT 1 FROM campaigns WHERE campaign_date=${date}::date`;
 if(exists.length)return {status:'already_prepared',date};
 const client=clientFactory({baseUrl:env.OFFER_API_BASE_URL,token:oidcToken??env.OFFER_API_TOKEN});
 const campaign=await prepare(client,{date,history:await history(sql)});
 if(campaign.date!==date||!campaign.pdf)throw Error('Invalid prepared campaign');
 const result=await save(campaign,sql);
 return {status:result.created?'prepared':'already_prepared',date};
}
