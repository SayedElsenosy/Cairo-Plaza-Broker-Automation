import {admin,privateHeaders,safeOrigin,cookie,hash,valid,setCookie} from '../src/admin.mjs';
import {database,recentHistory,savePrepared} from '../src/db.mjs';import {runtimeIdentity} from '../src/runtime-identity.mjs';import {cairoDate,createOfferClient,prepareDaily} from '../src/offer-client.mjs';
export const config={maxDuration:60};
export default async function handler(req,res){privateHeaders(res);try{const sql=database();if(!await admin(req,sql))return res.status(401).json({ok:false});if(req.method==='GET'){const [settings]=await sql`SELECT daily_time::text, generation_enabled,delivery_enabled FROM campaign_settings WHERE id=1`;const [verification]=await sql`SELECT state,checked_at FROM source_verification WHERE id=1`;const campaigns=await sql`SELECT campaign_date::text AS date,unit_code AS code,floor,status FROM campaigns ORDER BY campaign_date DESC LIMIT 15`;return res.status(200).json({ok:true,settings,verification,campaigns});}
if(req.method!=='POST')return res.status(405).json({ok:false});if(!safeOrigin(req))return res.status(403).json({ok:false});
const action=req.body?.action;
if(action==='logout'){const token=cookie(req,'__Host-broker_session');if(valid(token))await sql`DELETE FROM broker_admin_sessions WHERE token_hash=${hash(token)}`;res.setHeader('Set-Cookie',setCookie('__Host-broker_session','',0));return res.status(200).json({ok:true});}
if(action==='settings'){const time=req.body?.time;if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return res.status(400).json({ok:false});await sql`UPDATE campaign_settings SET daily_time=${time}::time WHERE id=1`;return res.status(200).json({ok:true});}
if(action!=='preview'&&action!=='prepare')return res.status(400).json({ok:false});
const date=cairoDate(),client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token:runtimeIdentity(req)}),history=await recentHistory(sql);
const campaign=await prepareDaily(client,{date,history});if(action==='prepare'){const result=await savePrepared(campaign,sql);if(!result.created)return res.status(409).json({ok:false,status:'already_prepared'});}
return res.status(200).json({ok:true,date,code:campaign.code,post:campaign.post,pdf:Buffer.from(campaign.pdf).toString('base64'),saved:action==='prepare'});
}catch{return res.status(503).json({ok:false,status:'unavailable'});}}
