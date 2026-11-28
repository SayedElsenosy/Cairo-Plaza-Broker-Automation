import {fullMessage} from './ai-message.mjs';
import {floorInventory} from './payment-policy.mjs';
import {createDailyCampaign,chooseUnit,verifyOffer,verifySummary} from './campaign.mjs';
export function cairoDate(now=new Date()){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const v=k=>p.find(x=>x.type===k).value;return v('year')+'-'+v('month')+'-'+v('day');
}
export function createOfferClient({baseUrl,token,fetchImpl=fetch}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'||typeof token!=='string'||token.length<32)throw Error('Configure secure offer service');
 async function call(path,body){
  const res=await fetchImpl(new URL(path,base),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,Accept:path.endsWith('/offer')?'application/pdf':'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(55000)});
  if(!res.ok)throw Error('Offer service rejected request: '+res.status);
  return res;
 }
 const client={
  async plans(){const r=await call('/api/broker/v1/plans');const j=await r.json();if(!Array.isArray(j.plans)||!j.plans.every(p=>typeof p.id==='string'&&typeof p.name==='string'&&Number.isInteger(p.months)))throw Error('Invalid payment plans');return j.plans;},
  async inventory(date,planId){const params=new URLSearchParams({date});if(planId)params.set('planId',planId);const r=await call('/api/broker/v1/inventory?'+params);const j=await r.json();if(j.date!==date||!Array.isArray(j.units))throw Error('Invalid inventory envelope');return j.units;},
  async message(date,catalog,correction){const r=await call('/api/broker/v1/marketing',{date,mode:'full',correction,facts:catalog.facts.filter(f=>f.id.startsWith('U')).map(f=>({id:f.id,text:f.id==='U0'?f.text.split(' في الدور ')[0]:f.hint,hint:f.hint,placeholder:'{{'+f.id+'}}'})),required:catalog.required});const j=await r.json();if(j.ok!==true||typeof j.post!=='string')throw Error('Full AI message unavailable');return j.post;},
  async pdf(c){const r=await call('/api/broker/v1/offer',{date:c.date,code:c.code,floor:c.floor,planId:c.snapshot.plan.id,snapshotHash:c.snapshotHash});return {snapshotHash:r.headers.get('x-offer-snapshot-sha256'),contentType:r.headers.get('content-type')?.split(';')[0],bytes:new Uint8Array(await r.arrayBuffer())};}
 };
 client.floorInventory=date=>floorInventory(client,date);return client;
}
export async function prepareDaily(client,{date=cairoDate(),history=[],planId,copy,draft,selection,exclude=[],randomIndex}={}){
 const inventory=()=>client.floorInventory?client.floorInventory(date):client.inventory(date,planId);
 const units=await inventory();
 if(selection&&!units.some(u=>u.code===selection.code&&u.floor===selection.floor))throw Error('Selected unit unavailable');
 const chosen=chooseUnit(selection?units.filter(u=>u.code===selection.code&&u.floor===selection.floor):units,history,date,{exclude,randomIndex}),c=createDailyCampaign(chosen,date,units,copy),generated=client.message?await fullMessage(client,chosen,date,units,draft):{},pdf=await client.pdf(c),fresh=await inventory();
 if(!client.floorInventory&&planId&&c.snapshot.plan.id!==planId)throw Error('Payment plan differs from selection');
 const matching=fresh.filter(u=>u.code===c.code&&u.floor===c.floor&&u.plan?.id===c.snapshot.plan.id);
 if(matching.length!==1)throw Error('Unit or payment plan no longer unique and available');
 verifySummary(c,fresh);
 return {...c,...verifyOffer(c,pdf,matching[0]),...generated};
}

export async function restoreCampaign(client,saved,today=cairoDate()){
 if(!saved||saved.date!==today||!['prepared','approved'].includes(saved.status)||!saved.planId||!saved.summaryHash)throw Error('Campaign cannot be reused');
 const inventory=()=>client.floorInventory?client.floorInventory(today):client.inventory(today,saved.planId);
 const units=await inventory();
 const match=units.filter(u=>u.code===saved.code&&u.floor===saved.floor&&u.plan?.id===saved.planId);
 if(match.length!==1)throw Error('Saved campaign changed');
 const c=createDailyCampaign(match[0],today,units);
 if(c.snapshotHash!==saved.snapshotHash||c.summaryHash!==saved.summaryHash)throw Error('Saved campaign changed');
 const pdf=await client.pdf(c),fresh=await inventory();
 const current=fresh.filter(u=>u.code===saved.code&&u.floor===saved.floor&&u.plan?.id===saved.planId);
 if(current.length!==1)throw Error('Saved campaign changed');
 verifySummary(c,fresh);
 return {...c,...verifyOffer(c,pdf,current[0]),post:saved.post};
}
