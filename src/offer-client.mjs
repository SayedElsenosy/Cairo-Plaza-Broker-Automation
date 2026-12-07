import {renderCatalogPdf,restoreCatalog} from './catalog-campaign.mjs';
import {fullMessage} from './ai-message.mjs';
import {floorInventory} from './payment-policy.mjs';
import {createCampaign,createDailyCampaign,chooseUnit,inventorySummary,verifyOffer,verifySummary} from './campaign.mjs';
export function cairoDate(now=new Date()){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const v=k=>p.find(x=>x.type===k).value;return v('year')+'-'+v('month')+'-'+v('day');
}
export function createOfferClient({baseUrl,token,fetchImpl=fetch}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'||typeof token!=='string'||token.length<32)throw Error('Configure secure offer service');
 async function call(path,body){
  const res=await fetchImpl(new URL(path,base),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(55000)});
  if(!res.ok){
   const detail=await res.clone().json().catch(()=>({}));
   throw Object.assign(Error('Offer service rejected request: '+res.status),{stage:new URL(path,base).pathname.split('/').at(-1),providerStatus:res.status,providerCode:Number.isInteger(detail.error_code)?detail.error_code:undefined});
  }
  return res;
 }
 const client={
  async projects(date){const j=await (await call('/api/broker/v2/catalog?'+new URLSearchParams({date}))).json();
   if(j.date!==date||!Array.isArray(j.projects)||!j.projects.every(p=>typeof p.id==='string'&&typeof p.name==='string'))throw Error('Project catalog unavailable');return j.projects;},
  async catalog(date,projectId){return (await call('/api/broker/v2/catalog?'+new URLSearchParams({date,projectId}))).json();},
  async catalogQuote(args){const response=await call('/api/broker/v2/offer',args),j=await response.json();
   if(j.language!=='ar'||!j.broker?.snapshotHash||response.headers.get('x-offer-snapshot-sha256')!==j.broker.snapshotHash)throw Error('Invalid broker quote');
   return j;},
  async plans(){const r=await call('/api/broker/v1/plans');const j=await r.json();if(!Array.isArray(j.plans)||!j.plans.every(p=>typeof p.id==='string'&&typeof p.name==='string'&&Number.isInteger(p.months)))throw Error('Invalid payment plans');return j.plans;},
  async inventory(date,planId){const params=new URLSearchParams({date,format:'node-v1'});if(planId)params.set('planId',planId);const r=await call('/api/broker/v1/inventory?'+params);const j=await r.json();if(j.date!==date||!Array.isArray(j.units))throw Error('Invalid inventory envelope');
   if(j.format==='node-v1'){
    if(!j.plan||j.plan.id!==planId)throw Error('Inventory plan differs from floor policy');
    const {brokerSchedule,brokerSnapshot}=await import('./vendor/offer-engine.mjs');
    const when=new Date(date+'T12:00:00Z');
    return (await Promise.all(j.units.map(async u=>{try{return {...await brokerSnapshot(u,j.plan,brokerSchedule(u,j.plan,when)),status:'AVAILABLE'};}catch{return null;}}))).filter(Boolean);
   }return j.units;},
  async message(date,catalog,correction){const r=await call('/api/broker/v1/marketing',{date,mode:'full',correction,facts:catalog.facts.filter(f=>f.id.startsWith('U')).map(f=>({id:f.id,text:f.id==='U0'?f.text.split(' في الدور ')[0]:f.hint,hint:f.hint,placeholder:'{{'+f.id+'}}'})),required:catalog.required});const j=await r.json();if(j.ok!==true||typeof j.post!=='string')throw Error('Full AI message unavailable');return j.post;},
  async pdf(c){const r=await call('/api/broker/v1/offer',{date:c.date,code:c.code,floor:c.floor,planId:c.snapshot.plan.id,snapshotHash:c.snapshotHash});const snapshotHash=r.headers.get('x-offer-snapshot-sha256');
   if(r.headers.get('content-type')?.includes('application/json')){
    if(snapshotHash!==c.snapshotHash)throw Error('Offer snapshot differs from preview');
    const data=await r.json();
    if(data.language!=='ar'||data.offer?.unit?.code!==c.code||data.offer?.issuedAt!==c.date||!Array.isArray(data.offer?.schedules)||data.offer.schedules.length!==1)throw Error('Invalid verified PDF input');
    const kinds={DOWN_PAYMENT:'down_payment',SECOND_DOWN_PAYMENT:'other',INSTALLMENT:'installment',MAINTENANCE:'maintenance'};
    const payments=data.offer.schedules[0].rows?.map(r=>{
     if(!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(r.amount)||!kinds[r.type]||typeof r.due!=='string')throw Error('Invalid verified payment');
     const [whole,decimal='']=r.amount.split('.'),amountMinor=Number(whole)*100+Number(decimal.padEnd(2,'0'));
     if(!Number.isSafeInteger(amountMinor))throw Error('Invalid verified payment');
     return {kind:kinds[r.type],amountMinor,dueDate:r.due};
    }).filter(r=>r.amountMinor>0);
    if(JSON.stringify(payments)!==JSON.stringify(c.snapshot.plan.payments))throw Error('PDF payments differ from verified preview');
    if(data.offer.cairoPremium!==true)throw Error('Cairo Plaza Studio PDF template missing');
    return {snapshotHash,contentType:'application/pdf',bytes:await renderCatalogPdf(data.offer)};
   }
   return {snapshotHash,contentType:r.headers.get('content-type')?.split(';')[0],bytes:new Uint8Array(await r.arrayBuffer())};}
 };
 client.floorInventory=date=>floorInventory(client,date);return client;
}
export async function prepareDaily(client,{date=cairoDate(),history=[],planId,copy,draft,selection,exclude=[],randomIndex,automatic=false}={}){
 const inventory=()=>client.floorInventory?client.floorInventory(date):client.inventory(date,planId);
 const units=await inventory();
 if(automatic)inventorySummary(units); // Reject ambiguous source identities before making a selection.
 if(selection&&!units.some(u=>u.code===selection.code&&u.floor===selection.floor))throw Error('Selected unit unavailable');
 const chosen=chooseUnit(selection?units.filter(u=>u.code===selection.code&&u.floor===selection.floor):units,history,date,{exclude,randomIndex,smallestPerFloor:automatic});
 const c=createDailyCampaign(chosen,date,automatic?[chosen]:units,copy);
 let generated={};
 if(client.message){
  try{generated=await fullMessage(client,chosen,date,units,draft);}
  catch(error){if(!automatic||draft)throw error;}
 }
 // A verified unit-only post is safe if AI is unavailable. Do not rely on
 // marketing copy or a project-wide summary that can change between groups.
 if(automatic&&!generated.post){
  generated={post:createCampaign(chosen,date).post,messageEngine:'verified_fallback'};
 }
 const pdf=await client.pdf(c),fresh=await inventory();
 if(!client.floorInventory&&planId&&c.snapshot.plan.id!==planId)throw Error('Payment plan differs from selection');
 const matching=fresh.filter(u=>u.code===c.code&&u.floor===c.floor&&u.plan?.id===c.snapshot.plan.id);
 if(matching.length!==1)throw Error('Unit or payment plan no longer unique and available');
 verifySummary(c,automatic?matching:fresh);
 return {...c,...verifyOffer(c,pdf,matching[0]),...generated};
}

export async function restoreCampaign(client,saved,today=cairoDate()){
 if(!saved||saved.date!==today||!['prepared','approved'].includes(saved.status)||!saved.planId||!saved.summaryHash)throw Error('Campaign cannot be reused');
 if(saved.projectId&&saved.projectId!=='cairo-plaza'){if(!saved.automatic)throw Error('Campaign cannot be reused');return restoreCatalog({client,saved,today,render:renderCatalogPdf});}
 const inventory=()=>client.floorInventory?client.floorInventory(today):client.inventory(today,saved.planId);
 const units=await inventory();
 const match=units.filter(u=>u.code===saved.code&&u.floor===saved.floor&&u.plan?.id===saved.planId);
 if(match.length!==1)throw Error('Saved campaign changed');
 const c=createDailyCampaign(match[0],today,saved.automatic?[match[0]]:units);
 if(c.snapshotHash!==saved.snapshotHash||c.summaryHash!==saved.summaryHash)throw Error('Saved campaign changed');
 const pdf=await client.pdf(c),fresh=await inventory();
 const current=fresh.filter(u=>u.code===saved.code&&u.floor===saved.floor&&u.plan?.id===saved.planId);
 if(current.length!==1)throw Error('Saved campaign changed');
 verifySummary(c,saved.automatic?current:fresh);
 return {...c,...verifyOffer(c,pdf,current[0]),post:saved.post};
}
