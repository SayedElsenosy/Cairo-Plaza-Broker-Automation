import {timingSafeEqual} from 'node:crypto';
import {database,recentHistory,savePrepared} from './db.mjs';
import {cairoDate,createOfferClient,prepareDaily} from './offer-client.mjs';

export function jobAuthorized(header,secret){
 if(typeof secret!=='string'||secret.length<32||typeof header!=='string')return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function cairoClock(now){return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);}
export async function runPrepareJob({sql=database(),env=process.env,now=new Date(),scheduled=false,oidcToken,clientFactory=createOfferClient,prepare=prepareDaily,history=recentHistory,save=savePrepared}={}){
 const date=cairoDate(now);
 const [settings]=await sql`SELECT generation_enabled,payment_plan_id,daily_time::text AS daily_time FROM campaign_settings WHERE id=1`;
 if(!settings?.generation_enabled)return {status:'disabled',date};
 if(scheduled&&(!settings.daily_time||cairoClock(now)<settings.daily_time.slice(0,5)))return {status:'not_due',date};
 const exists=await sql`SELECT 1 FROM campaigns WHERE campaign_date=${date}::date`;
 if(exists.length)return {status:'already_prepared',date};
 const client=clientFactory({baseUrl:env.OFFER_API_BASE_URL,token:oidcToken??env.OFFER_API_TOKEN});
 const campaign=await prepare(client,{date,history:await history(sql),planId:settings.payment_plan_id??undefined});
 if(campaign.date!==date||!campaign.pdf)throw Error('Invalid prepared campaign');
 const result=await save(campaign,sql);
 return {status:result.created?'prepared':'already_prepared',date};
}
