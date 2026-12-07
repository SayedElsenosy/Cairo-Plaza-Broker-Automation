import pg from 'pg';
import {cairoDate,createOfferClient,restoreCampaign} from '../../src/offer-client.mjs';
import {prepareCatalog,renderCatalogPdf} from '../../src/catalog-campaign.mjs';
import {previouslyOffered} from '../../src/automatic-daily.mjs';
import {readDispatchCampaign} from '../../src/dispatch-campaign.mjs';
import {tag} from './database.mjs';

const date='2026-12-07', project={id:'aqmar'};
const verifiedPdf=bytes=>Buffer.from(bytes).subarray(0,5).toString()==='%PDF-';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,query_timeout:20000,max:2});
const sql=tag(pool);
let step='read_held_campaign', dbg={};
try{
 if(cairoDate()!==date)throw Error('bad_date');
 const saved=await readDispatchCampaign(date,sql);
 const [state]=await sql`SELECT auto_enabled, EXISTS(SELECT 1 FROM wa_attempts a JOIN wa_jobs j ON j.id=a.job_id WHERE a.campaign_date=${date}::date AND j.kind='auto' AND a.network_started) AS started FROM wa_sender_settings WHERE id=1`;
 if(state?.auto_enabled!==false||state.started||!saved?.automatic||saved.projectId!==project.id||saved.queueVersion!==1)throw Error('unsafe_campaign_state');
 const client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token:process.env.OFFER_API_TOKEN});
 let oldIssue=null, replacement=null, final, originalCatalogMatch=null, originalOtherFloor=false;
 step='validate_original';
 try{final=await restoreCampaign(client,saved,date);}
 catch(e){
  if(![404,409,410].includes(e?.providerStatus)&&e.message!=='Saved campaign changed')throw e;
  oldIssue=e.providerStatus||'identity_changed';dbg.original=oldIssue;
 }
 if(!final){
  step='select_replacement';
  const inventory=await client.catalog(date,project.id);
  if(inventory.date!==date||inventory.project?.id!==project.id||!Array.isArray(inventory.available))throw Error('bad_catalog');
  dbg.catalogCount=inventory.available.length;
  originalCatalogMatch=inventory.available.some(x=>x.code===saved.code&&x.floor===saved.floor);
  originalOtherFloor=inventory.available.some(x=>x.code===saved.code&&x.floor!==saved.floor);
  dbg.originalCatalogMatch=originalCatalogMatch;dbg.originalOtherFloor=originalOtherFloor;
  step='read_delivery_history';
  const prior=(await previouslyOffered(date,sql)).filter(x=>x.project===project.id);
  const history=[...prior,{code:saved.code,floor:null}];
  let requests=0;dbg.responses={};dbg.floorCandidates=inventory.available.filter(x=>x.floor===saved.floor).length;
  const offer=async args=>{if(++requests>24)throw Error('candidate_limit');try{const out=await client.catalogQuote(args);dbg.responses.ok=(dbg.responses.ok||0)+1;return out;}catch(e){const k=Number.isInteger(e.providerStatus)?String(e.providerStatus):e.message==='Invalid broker quote'?'invalid_quote':'other';dbg.responses[k]=(dbg.responses[k]||0)+1;throw e;}};
  for(const sameFloor of [true,false]){
   const available=inventory.available.filter(x=>sameFloor?x.floor===saved.floor:x.floor!==saved.floor);
   step=sameFloor?'verify_ground_candidates':'verify_other_candidates';
   replacement=await prepareCatalog({client:{catalog:async()=>({...inventory,available}),catalogQuote:offer},date,project,history,render:renderCatalogPdf});
   if(replacement)break;
  }
  if(!replacement)throw Error('no_candidate');
  step='revalidate_replacement';
  final=await restoreCampaign(client,{...saved,code:replacement.code,floor:replacement.floor,
   planId:replacement.snapshot.plan.id,post:replacement.post,snapshotHash:replacement.snapshotHash,summaryHash:replacement.summaryHash},date);
 }
 if(!verifiedPdf(final.pdf))throw Error('invalid_pdf');
 step='stage_verified_payload';
 const payload={date,project:project.id,sourceQueueId:saved.queueId,sourceQueueVersion:saved.queueVersion,
   sourceHash:saved.snapshotHash,oldIssue,originalCatalogMatch,originalOtherFloor,pdfBytes:final.pdf.byteLength,
   replacement:replacement?{code:replacement.code,floor:replacement.floor,post:replacement.post,snapshot:replacement.snapshot,
     snapshotHash:replacement.snapshotHash,summaryHash:replacement.summaryHash}:null};
 await sql`INSERT INTO public.broker_recovery_20261207(id,payload) VALUES('aqmar-v1',${JSON.stringify(payload)}::jsonb)`;
 console.log(JSON.stringify({stage:'verified_pdf_staged',replacement:Boolean(replacement)}));
}catch(e){
 // Public job output must not disclose quote data, credentials, or database details.
 const reason=['bad_catalog','bad_date','unsafe_campaign_state','candidate_limit','no_candidate','invalid_pdf','Invalid broker quote','Saved campaign changed','Invalid verified PDF'].includes(e?.message)?e.message:null;
 console.error(JSON.stringify({stage:step,reason,dbg,status:Number.isInteger(e?.providerStatus)?e.providerStatus:null,
    code:typeof e?.code==='string'&&/^[A-Z0-9_]{4,15}$/.test(e.code)?e.code:null}));
 process.exitCode=1;
}finally{await pool.end();}
