import {admin,privateHeaders,safeOrigin} from '../src/admin.mjs';
import {database,recentHistory} from '../src/db.mjs';
import {runtimeIdentity} from '../src/runtime-identity.mjs';
import {cairoDate,createOfferClient,prepareDaily} from '../src/offer-client.mjs';
import {validQueueMeta} from '../src/campaign-queue.mjs';
import {validId} from '../src/sender-settings.mjs';
export const config={maxDuration:60};
const unitRef=v=>v&&typeof v.code==='string'&&v.code.length>0&&v.code.length<=120&&['basement','ground','first','second','third','fourth','fifth','sixth'].includes(v.floor);
const version=v=>Number.isSafeInteger(v)&&v>=0;
export function createCampaignsHandler({dbFactory=database,authorize=admin,clientFactory=createOfferClient,identity=runtimeIdentity,prepare=prepareDaily,today=cairoDate}={}){return async(req,res)=>{
 privateHeaders(res);
 try{
  if(!['GET','POST'].includes(req.method))return res.status(405).json({ok:false});
  if(req.method==='POST'&&!safeOrigin(req))return res.status(403).json({ok:false});
  const sql=dbFactory();if(!await authorize(req,sql))return res.status(401).json({ok:false});
  const date=today();
  if(req.method==='GET'){
   const campaigns=await sql`SELECT id::text,name,start_date::text,status,version,unit_code,floor,post,generated_on::text,activated_date::text,issue FROM campaign_queue q ORDER BY CASE q.status WHEN 'scheduled' THEN 0 WHEN 'draft' THEN 1 WHEN 'needs_review' THEN 2 ELSE 3 END,q.start_date,q.id LIMIT 100`;
   return res.status(200).json({ok:true,today:date,campaigns});
  }
  const b=req.body||{};
  if(b.action==='create'){
   if(!validQueueMeta(b.name,b.startDate,date))return res.status(400).json({ok:false,status:'invalid_campaign'});
   const [item]=await sql`INSERT INTO campaign_queue(name,start_date) VALUES(${b.name.trim()},${b.startDate}::date) RETURNING *,id::text,start_date::text`;
   return res.status(200).json({ok:true,item});
  }
  if(!validId(b.id))return res.status(400).json({ok:false,status:'invalid_campaign'});
  const [q]=await sql`SELECT *,id::text,start_date::text,generated_on::text FROM campaign_queue WHERE id=${b.id}::bigint`;
  if(!q)return res.status(404).json({ok:false,status:'campaign_missing'});
  if(b.action==='open')return res.status(200).json({ok:true,item:q});
  if(!version(b.version)||q.version!==b.version)return res.status(409).json({ok:false,status:'draft_changed'});
  if(b.action==='cancel'){
   const rows=await sql`UPDATE campaign_queue SET status='cancelled',version=version+1,updated_at=now() WHERE id=${q.id}::bigint AND version=${q.version} AND status IN ('draft','scheduled','needs_review') RETURNING id`;
   return res.status(rows.length?200:409).json({ok:rows.length===1,status:rows.length?'cancelled':'campaign_locked'});
  }
  if(!validQueueMeta(b.name,b.startDate,date))return res.status(400).json({ok:false,status:'invalid_campaign'});
  if(b.action==='save'){
   const [item]=await sql`UPDATE campaign_queue SET name=${b.name.trim()},start_date=${b.startDate}::date,status='scheduled',issue=NULL,next_attempt_at=now(),version=version+1,updated_at=now() WHERE id=${q.id}::bigint AND version=${q.version} AND status='draft' AND post IS NOT NULL AND message_draft IS NOT NULL AND snapshot IS NOT NULL RETURNING *,id::text,start_date::text`;
   return res.status(item?200:409).json({ok:Boolean(item),item,status:item?'scheduled':'generate_first_or_changed'});
  }
  if(b.action!=='generate'||!['draft','needs_review'].includes(q.status))return res.status(409).json({ok:false,status:'campaign_locked'});
  if(b.avoid!==undefined&&!unitRef(b.avoid))return res.status(400).json({ok:false,status:'invalid_selection'});
  const reserved=await sql`SELECT unit_code AS code,floor FROM campaign_queue WHERE id<>${q.id}::bigint AND status='scheduled' AND abs(start_date-${b.startDate}::date)<30`;
  const client=clientFactory({baseUrl:process.env.OFFER_API_BASE_URL,token:identity(req)});
  const c=await prepare(client,{date,history:await recentHistory(sql),exclude:[...reserved,...(b.avoid?[b.avoid]:[])]});
  if(!c.pdf||!c.messageDraft||!c.snapshot||!c.post)throw Error('Verified AI preview required');
  const [item]=await sql`UPDATE campaign_queue SET name=${b.name.trim()},start_date=${b.startDate}::date,status='draft',unit_code=${c.code},floor=${c.floor},payment_plan_id=${c.snapshot.plan.id},snapshot=${JSON.stringify(c.snapshot)}::jsonb,snapshot_hash=${c.snapshotHash},summary_hash=${c.summaryHash},message_draft=${JSON.stringify(c.messageDraft)}::jsonb,post=${c.post},generated_on=${date}::date,issue=NULL,version=version+1,updated_at=now() WHERE id=${q.id}::bigint AND version=${q.version} AND status IN ('draft','needs_review') RETURNING *,id::text,start_date::text,generated_on::text`;
  if(!item)return res.status(409).json({ok:false,status:'draft_changed'});
  return res.status(200).json({ok:true,item,pdf:Buffer.from(c.pdf).toString('base64')});
 }catch(error){
  console.error(JSON.stringify({event:'campaign_request_failed',action:['generate','save','create','cancel','open'].includes(req.body?.action)?req.body.action:'read',stage:error.stage||'validation',providerStatus:error.providerStatus,providerCode:error.providerCode,reason:error.stage?'offer_service':'campaign_validation'}));
  const labels={'No non-repeated available units':'no_eligible_unit','No verified available units':'no_eligible_unit','AI message facts changed':'campaign_stale'};
  return res.status(503).json({ok:false,status:labels[error.message]||(error.providerCode===1102?'source_capacity_exceeded':error.stage==='marketing'?'ai_generation_unavailable':error.stage==='offer'?'pdf_source_unavailable':error.stage?'inventory_source_unavailable':null)||(req.body?.action==='save'?'save_unavailable':'source_or_generation_unavailable')});
 }
};}
export default createCampaignsHandler();
