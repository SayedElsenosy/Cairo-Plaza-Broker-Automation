import {createOfferClient,cairoDate} from '../src/offer-client.mjs';
import {prepareCatalog,renderCatalogPdf} from '../src/catalog-campaign.mjs';
async function check(){
 const client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token:process.env.OFFER_API_TOKEN,fetchImpl:async (url,opts)=>{
  const r=await fetch(url,opts);
  if(!r.ok){const body=await r.clone().json().catch(()=>null);const err=String(body?.error??'');
   const allowed=/^(?:Original offer brochure (?:unavailable|is too large|did not pass integrity checks|is not configured)|fetch failed|Network connection lost\.|Failed to fetch|Invalid URL string|The operation was aborted(?: due to timeout)?\.?|Offer changed or unavailable|Unit does not exist in the live inventory|Invalid payment plan|Invalid broker scope|Project inventory is not connected|Unauthorized|Broker offer unavailable|Brochure version mismatch|Too many subrequests[^\r\n]*)$/i;
   console.error(url.pathname,r.status,allowed.test(err)?err:/^(?:[A-Za-z0-9_ .,'():\-]+)$/.test(err)&&!/password|bearer|authorization|secret|cookie|jwt/i.test(err)?err.replace(/[A-Za-z0-9_\-]{12,}/g,'[redacted]').replace(/\d{4,}/g,'#').slice(0,150):'not classified',Number.isInteger(body?.error_code)?body.error_code:'');
  }
  return r;
 }});
 const date=cairoDate();
 const all=await client.projects(date);
 const checked=await Promise.allSettled(['aqmar','nasa'].map(async projectId=>{
  console.log('Checking',projectId);
  const project=all.find(p=>p.id===projectId);if(!project)throw Error(projectId+' catalog not present');
  const c=await prepareCatalog({client,date,project,history:[],render:renderCatalogPdf});
  if(!c?.pdf)throw Error(projectId+' has no verified live unit');
  const pdf=Buffer.from(c.pdf);
  const pages=(pdf.toString('latin1').match(/\/Type \/Page\s/g)||[]).length;
  if(pdf.length<200000||pages<(projectId==='aqmar'?10:7))throw Error(projectId+' brochure missing from generated PDF');
  console.log('Verified',projectId,'live inventory and Studio brochure PDF:',pages,'pages');
 }));
 if(checked.some(x=>x.status==='rejected'))throw Error('At least one project did not pass');
}
try{await check();}catch(e){
 const message=String(e.message||'');
 const safe=/^(?:(?:aqmar|nasa) (?:catalog not present|has no verified live unit|brochure missing from generated PDF)|Offer service rejected request: \d+|Approved Studio brochure PDF missing|Invalid broker quote)$/;
 console.error('Read-only smoke failed:',safe.test(message)?message:'unverified availability or renderer');
 process.exitCode=1;
}
