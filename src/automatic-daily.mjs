import {hasApprovedPdfTemplate} from './approved-pdf-templates.mjs';
import {prepareCatalog,projectRotation,renderCatalogPdf} from './catalog-campaign.mjs';
import {readDispatchCampaign} from './dispatch-campaign.mjs';
import {prepareDaily} from './offer-client.mjs';

export const automaticDraftKind='automatic_daily';
export function preparationWindow(clock,sendTime){
 const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3,5));
 return minutes(clock)>=Math.max(0,minutes(sendTime)-60);
}

// Lasting, conservative deduplication: a send with an unknown receipt is not safe to repeat.
export async function previouslyOffered(date,sql){
 return sql`SELECT
  COALESCE(j.campaign_unit_code,q.unit_code,c.unit_code) AS code,COALESCE(q.floor,CASE WHEN j.campaign_unit_code IS NULL OR j.campaign_unit_code=c.unit_code THEN c.floor END) AS floor, max(j.campaign_date)::text AS date,
  COALESCE(q.snapshot->>'project','cairo-plaza') AS project
  FROM wa_jobs j LEFT JOIN campaign_queue q ON q.id=j.campaign_queue_id
  LEFT JOIN campaigns c ON c.campaign_date=j.campaign_date
  WHERE j.kind='auto' AND j.campaign_date < ${date}::date
  AND (j.status IN ('sent','sending','uncertain') OR EXISTS
   (SELECT 1 FROM wa_attempts a WHERE a.job_id=j.id AND a.network_started))
  AND COALESCE(j.campaign_unit_code,q.unit_code,c.unit_code) IS NOT NULL GROUP BY 1,2,4`;
}

// A single statement works with both the Neon HTTP sql tag and PostgreSQL.
// A competing insert is rolled back together with its queue row by unique campaign_date.
export async function saveAutomaticDaily(c,sql){
 if(!c?.pdf||!c.post||!c.snapshotHash||!c.summaryHash||!c.snapshot?.plan?.id||c.snapshot.code!==c.code||c.snapshot.floor!==c.floor)
  throw Error('Verified campaign required');
 if(!hasApprovedPdfTemplate(c.snapshot.project??'cairo-plaza'))throw Error('Studio PDF template not approved');
 try{
  const [row]=await sql`WITH queued AS (
   INSERT INTO campaign_queue(name,start_date,status,version,unit_code,floor,payment_plan_id,snapshot,
    snapshot_hash,summary_hash,message_draft,post,generated_on,activated_date)
   SELECT ${'حملة تلقائية · '+(c.snapshot.projectName||'كايرو بلازا').slice(0,75)+' · '+c.date},${c.date}::date,'activated',1,${c.code},${c.floor},
    ${c.snapshot.plan.id},${JSON.stringify(c.snapshot)}::jsonb,${c.snapshotHash},${c.summaryHash},
    ${JSON.stringify({kind:automaticDraftKind,draft:c.messageDraft??null})}::jsonb,${c.post},${c.date}::date,${c.date}::date
   FROM wa_sender_settings w CROSS JOIN campaign_settings s
   WHERE w.id=1 AND w.auto_enabled AND s.id=1 AND s.generation_enabled
    AND ${c.date}::date=(now() AT TIME ZONE 'Africa/Cairo')::date
    AND NOT EXISTS(SELECT 1 FROM campaign_queue q WHERE q.start_date=${c.date}::date AND q.status='scheduled')
    AND NOT EXISTS(SELECT 1 FROM campaigns a WHERE a.campaign_date=${c.date}::date)
   RETURNING id,start_date,version,unit_code,floor,payment_plan_id,snapshot_hash,summary_hash,post
  )
  INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,post,payment_plan_id,summary_hash,queue_id,queue_version)
  SELECT start_date,unit_code,floor,snapshot_hash,post,payment_plan_id,summary_hash,id,version FROM queued RETURNING id::text`;
  return {status:row?'activated':await readDispatchCampaign(c.date,sql)?'already_prepared':'deferred'};
 }catch(error){
  if(error?.code==='23505'&&await readDispatchCampaign(c.date,sql))return {status:'already_prepared'};
  throw error;
 }
}

export async function prepareAutomaticDaily({sql,client,date,prepare=prepareDaily,save=saveAutomaticDaily,multi=false,render=renderCatalogPdf}){
 if(await readDispatchCampaign(date,sql))return {status:'already_prepared'};
 const [state]=await sql`SELECT w.auto_enabled,EXISTS(SELECT 1 FROM campaigns WHERE campaign_date=${date}::date) AS has_daily
  FROM wa_sender_settings w WHERE w.id=1`;
 if(!state?.auto_enabled)return {status:'disabled'};
 if(state.has_daily)return {status:'campaign_identity_conflict'};
 const exclude=await previouslyOffered(date,sql);
 if(multi){
  let projects;
  try{projects=projectRotation((await client.projects(date)).filter(p=>hasApprovedPdfTemplate(p.id)),exclude);}
  catch{return {status:'retry'};}
  let failed=false;
  for(const project of projects){
   const history=exclude.filter(x=>(x.project??'cairo-plaza')===project.id);
   let c;
   try{c=project.id==='cairo-plaza'?await prepare(client,{date,exclude:history,automatic:true}):
    await prepareCatalog({client,date,project,history,render});}
   catch(e){if(e.message!=='No non-repeated available units'&&e.message!=='No verified available units')failed=true;continue;}
   if(c)return save(c,sql);
  }
  return {status:failed?'retry':'no_eligible_unit'};
 }
 let c;
 try{
  c=await prepare(client,{date,exclude:exclude.filter(x=>(x.project??'cairo-plaza')==='cairo-plaza'),automatic:true});
 }catch(error){
  if(error.message==='No non-repeated available units'||error.message==='No verified available units')
   return {status:'no_eligible_unit'};
  return {status:'retry'};
 }
 return save(c,sql);
}
