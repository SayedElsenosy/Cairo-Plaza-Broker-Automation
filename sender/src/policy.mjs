import {cairoDate} from '../../src/offer-client.mjs';
export const cairoTime=now=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
export function allowed(settings,group,job,now=new Date()){
 return Boolean((job.kind==='test'?settings.manual_enabled:settings.auto_enabled)&&group.enabled&&group.permission_verified_at&&group.provider_group_id===job.jid&&job.jid.endsWith('@g.us')&&job.campaign_date===cairoDate(now)&&(job.kind==='test'||group.paused===false));
}
export function gapMs(settings,random=Math.random){return Math.floor((settings.gap_min+random()*(settings.gap_max-settings.gap_min))*60000);}
