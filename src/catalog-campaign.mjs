import {createHash} from 'node:crypto';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const CAIRO='cairo-plaza';
const compact=v=>String(v??'').replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,120);
const normalized=code=>String(code).normalize('NFKC').trim().toUpperCase();
const number=new Intl.NumberFormat('en-EG',{maximumFractionDigits:2});
const money=v=>number.format(Number(v))+' جنيه';
const never=(a,b)=>(a||'').localeCompare(b||'');
const recent=(rows,key)=>rows.reduce((m,r)=>{
 const k=key(r); if(k&&r.date&&(m.get(k)||'')<r.date)m.set(k,r.date);return m;
},new Map());

export function projectRotation(projects,history){
 const last=recent(history,r=>r.project??CAIRO);
 return [...projects].sort((a,b)=>never(last.get(a.id),last.get(b.id))||a.id.localeCompare(b.id));
}

export function chooseCatalogUnit(units,history){
 const excluded=new Set(history.map(r=>JSON.stringify([r.floor??null,normalized(r.code)])));
 const last=recent(history,x=>x.floor);
 const chosen=new Map();
 const order=(a,b)=>a.area-b.area||a.code.localeCompare(b.code,'en',{numeric:true})||a.floor.localeCompare(b.floor);
 for(const u of units){
  if(typeof u.floor!=='string'||!u.floor||typeof u.code!=='string'||!u.code||!Number.isFinite(u.area)||u.area<=0)continue;
  const code=normalized(u.code);
  if(excluded.has(JSON.stringify([u.floor,code]))||excluded.has(JSON.stringify([null,code])))continue;
  if(!chosen.has(u.floor)||order(u,chosen.get(u.floor))<0)chosen.set(u.floor,u);
 }
 return [...chosen.values()].sort((a,b)=>never(last.get(a.floor),last.get(b.floor))||order(a,b))[0]??null;
}

function verifyQuote(data,{date,projectId,code,floor,planId,snapshotHash}){
 const q=data?.broker,s=q?.snapshot,offer=data?.offer;
 if(!s||!offer||digest(s)!==q.snapshotHash||(snapshotHash&&snapshotHash!==q.snapshotHash)||
  s.project!==projectId||!compact(s.projectName)||s.code!==code||s.floor!==floor||s.date!==date||s.plan?.id!==planId||
  offer.project!==s.projectName||offer.unit?.code!==code||offer.unit?.floor!==floor||offer.issuedAt!==date||
  !Array.isArray(offer.schedules)||offer.schedules.length!==1||digest(offer.schedules[0])!==digest(s.schedule)||
  Number(offer.unit.area.replace(/[,\s]/g,''))!==s.area||Number(offer.unit.price.replace(/[,\s]/g,''))!==Number(s.listPrice))
  throw Error('Saved campaign changed');
 // Never send the generic PDF when the Studio requires Kawn's original layout.
 const artwork=projectId==='kawn'?['Kawn',offer.kawnArtwork,['intro','clinic','end']]:projectId==='vida'?['Vida',offer.vidaArtwork,['intro','end']]:null;
 if(artwork&&!artwork[2].every(key=>typeof artwork[1]?.[key]==='string'&&artwork[1][key].length>0))
  throw Error(artwork[0]+' Studio PDF artwork missing');
 if(projectId==='aqmar'||projectId==='nasa'){
  const art=offer.brochureArtwork;
  if(art?.project!==projectId||art.introPages!==(projectId==='aqmar'?7:4)||art.endPages!==1||
   ![art.intro,art.end].every(part=>typeof part==='string'&&part.startsWith('JVBERi0')))
   throw Error('Approved Studio brochure PDF missing');
 }
 return q;
}

function verifiedText(s){
 const floors={'-1':'البيزمنت','0':'الأرضي','1':'الأول','2':'الثاني','3':'الثالث','4':'الرابع','5':'الخامس','6':'السادس'};
 const rows=s.schedule.rows;
 const installments=rows.filter(r=>r.type==='INSTALLMENT');
 const min=Math.min(...installments.map(r=>Number(r.amount))),max=Math.max(...installments.map(r=>Number(r.amount)));
 const second=rows.filter(r=>r.type==='SECOND_DOWN_PAYMENT').filter(r=>Number(r.amount)>0);
 const lines=['🏢 '+compact(s.projectName),'كود الوحدة: '+compact(s.code),'الدور: '+(floors[s.floor]??compact(s.floor)),
  'المساحة: '+number.format(s.area)+' م²','إجمالي سعر الوحدة وفق الخطة: '+money(s.totalPrice),
  'المقدم: '+money(s.plan.downPayment),'مدة السداد: '+number.format(s.plan.months)+' شهر'];
 if(installments.length)lines.push('الأقساط: '+installments.length+(s.plan.interval===3?' قسط ربع سنوي':s.plan.interval===1?' قسط شهري':' قسط')+'، '+(min===max?money(min):'من '+money(min)+' إلى '+money(max)));
 for(const row of second)lines.push('دفعة إضافية: '+money(row.amount)+' بتاريخ '+compact(row.due));
 return lines.join('\n');
}
export async function prepareCatalog({client,date,project,history,render}){
 const cat=await client.catalog(date,project.id);
 if(cat.date!==date||cat.project?.id!==project.id||!cat.planId||!Array.isArray(cat.available))throw Error('Catalog unavailable');
 const units=[...cat.available];
 while(units.length){
  const u=chooseCatalogUnit(units,history);
  if(!u)return null;
  const args={date,projectId:project.id,code:u.code,floor:u.floor,planId:cat.planId};
  try{
   const data=await client.catalogQuote(args),q=verifyQuote(data,args);
   if(q.snapshot.area!==u.area)throw Error('Saved campaign changed');
   const pdf=await render(data.offer);
   if(Buffer.from(pdf).subarray(0,5).toString()!=='%PDF-')throw Error('Invalid verified PDF');
   return {date,code:u.code,floor:u.floor,snapshot:q.snapshot,snapshotHash:q.snapshotHash,summaryHash:q.snapshotHash,post:verifiedText(q.snapshot),pdf};
  }catch(e){
   if(![404,409].includes(e?.providerStatus)&&e.message!=='Saved campaign changed')throw e;
   units.splice(units.indexOf(u),1); // unit changed mid-read, try the next verified one
  }
 }
 return null;
}
export async function restoreCatalog({client,saved,today,render}){
 const args={date:today,projectId:saved.projectId,code:saved.code,floor:saved.floor,planId:saved.planId,snapshotHash:saved.snapshotHash};
 const data=await client.catalogQuote(args),q=verifyQuote(data,args);
 if(saved.summaryHash!==q.snapshotHash||saved.post!==verifiedText(q.snapshot))throw Error('Saved campaign changed');
 const pdf=await render(data.offer);
 if(Buffer.from(pdf).subarray(0,5).toString()!=='%PDF-')throw Error('Invalid verified PDF');
 return {date:today,projectId:saved.projectId,code:saved.code,floor:saved.floor,snapshotHash:saved.snapshotHash,summaryHash:saved.summaryHash,post:saved.post,snapshot:q.snapshot,pdf};
}

export const renderCatalogPdf=async data=>(await import('./vendor/offer-engine.mjs')).createArabicOfferPdf(data);
