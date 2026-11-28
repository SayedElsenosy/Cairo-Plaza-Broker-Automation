import {groupName} from '../src/groups.mjs';
import {admin,privateHeaders,safeOrigin,cookie,hash,valid,setCookie} from '../src/admin.mjs';
import {database,readCampaign} from '../src/db.mjs';import {runtimeIdentity} from '../src/runtime-identity.mjs';import {cairoDate,createOfferClient,restoreCampaign} from '../src/offer-client.mjs';
export const config={maxDuration:60};
export default async function handler(req,res){privateHeaders(res);try{const sql=database();if(!await admin(req,sql))return res.status(401).json({ok:false});if(req.method==='GET'){const [settings]=await sql`SELECT daily_time::text, generation_enabled,delivery_enabled,payment_plan_id FROM campaign_settings WHERE id=1`;const [verification]=await sql`SELECT state,checked_at FROM source_verification WHERE id=1`;const campaigns=await sql`SELECT campaign_date::text AS date,unit_code AS code,floor,status FROM campaigns ORDER BY campaign_date DESC LIMIT 15`;const plans=[];const groups=await sql`SELECT g.id::text,g.name,g.enabled,g.provider_group_id AS jid,s.daily_time::text AS daily_time,s.paused FROM broker_groups g LEFT JOIN broker_group_schedule_drafts s ON s.group_id=g.id ORDER BY g.name LIMIT 500`;return res.status(200).json({ok:true,settings,verification,campaigns,plans,groups,today:cairoDate()});}
if(req.method!=='POST')return res.status(405).json({ok:false});if(!safeOrigin(req))return res.status(403).json({ok:false});
const action=req.body?.action;
if(['preview','prepare'].includes(action))return res.status(410).json({ok:false,status:'use_campaigns'});
if(action==='group-schedule'){
 const {groupId,time,paused}=req.body;
 if(typeof groupId!=='string'||!/^\d{1,20}$/.test(groupId)||typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||typeof paused!=='boolean')return res.status(400).json({ok:false,status:'invalid_schedule'});
 const rows=await sql`INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) SELECT id,${time}::time,${paused} FROM broker_groups WHERE id=${groupId}::bigint ON CONFLICT(group_id) DO UPDATE SET daily_time=EXCLUDED.daily_time,paused=EXCLUDED.paused,updated_at=now() RETURNING group_id`;
 return res.status(rows.length?200:404).json({ok:rows.length===1,delivery:'disabled'});
}

if(action==='logout'){const token=cookie(req,'__Host-broker_session');if(valid(token))await sql`DELETE FROM broker_admin_sessions WHERE token_hash=${hash(token)}`;res.setHeader('Set-Cookie',setCookie('__Host-broker_session','',0));return res.status(200).json({ok:true});}
if(action==='group-add'){const name=groupName(req.body?.name);if(!name)return res.status(400).json({ok:false,status:'invalid_group'});const rows=await sql`INSERT INTO broker_groups(name) VALUES(${name}) ON CONFLICT DO NOTHING RETURNING id`;return res.status(rows.length?200:409).json({ok:rows.length===1,status:rows.length?'created':'duplicate_group'});}
if(action==='settings'){const time=req.body?.time;if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return res.status(400).json({ok:false});await sql`UPDATE campaign_settings SET daily_time=${time}::time WHERE id=1`;return res.status(200).json({ok:true});}
if(action!=='preview'&&action!=='prepare'&&action!=='restore')return res.status(400).json({ok:false});
const date=cairoDate(),client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token:runtimeIdentity(req)});
if(action==='restore'){const saved=await readCampaign(date,sql);if(!saved)return res.status(404).json({ok:false,status:'no_campaign'});try{const campaign=await restoreCampaign(client,saved,date);return res.status(200).json({ok:true,date,code:campaign.code,floor:campaign.floor,post:campaign.post,pdf:Buffer.from(campaign.pdf).toString('base64'),saved:true});}catch(e){if(['Saved campaign changed','Campaign cannot be reused','Inventory summary changed; regenerate','Offer or current inventory differs from campaign; regenerate'].includes(e.message))return res.status(409).json({ok:false,status:'campaign_stale'});throw e;}}
}catch(error){if(error.message==='No non-repeated available units')return res.status(409).json({ok:false,status:'no_eligible_unit'});if(error.message==='Selected unit unavailable')return res.status(409).json({ok:false,status:'preview_changed'});return res.status(503).json({ok:false,status:'unavailable'});}}
