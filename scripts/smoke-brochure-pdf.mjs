import {createOfferClient,cairoDate} from '../src/offer-client.mjs';
import {prepareCatalog,renderCatalogPdf} from '../src/catalog-campaign.mjs';
async function check(){
 const client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token:process.env.OFFER_API_TOKEN});
 const date=cairoDate();
 const all=await client.projects(date);
 for(const projectId of ['aqmar','nasa']){
  const project=all.find(p=>p.id===projectId);if(!project)throw Error(projectId+' catalog not present');
  const c=await prepareCatalog({client,date,project,history:[],render:renderCatalogPdf});
  if(!c?.pdf)throw Error(projectId+' has no verified live unit');
  const pdf=Buffer.from(c.pdf);
  const pages=(pdf.toString('latin1').match(/\/Type \/Page\s/g)||[]).length;
  if(pdf.length<200000||pages<(projectId==='aqmar'?10:7))throw Error(projectId+' brochure missing from generated PDF');
  console.log('Verified',projectId,'live inventory and Studio brochure PDF:',pages,'pages');
 }
}
try{await check();}catch(e){
 const message=String(e.message||'');
 const safe=/^(?:(?:aqmar|nasa) (?:catalog not present|has no verified live unit|brochure missing from generated PDF)|Offer service rejected request: \d+|Approved Studio brochure PDF missing|Invalid broker quote)$/;
 console.error('Read-only smoke failed:',safe.test(message)?message:'unverified availability or renderer');
 process.exitCode=1;
}
