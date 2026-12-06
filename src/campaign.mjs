import {planCaption} from './payment-policy.mjs';
import {createHash,randomInt} from 'node:crypto';
import {marketingCopy} from './marketing-copy.mjs';
const floors={basement:'البيزمنت | Basement',ground:'الأرضي | Ground Floor',first:'الأول | First Floor',second:'الثاني | Second Floor',third:'الثالث | Third Floor',fourth:'الرابع | Fourth Floor',fifth:'الخامس | Fifth Floor',sixth:'السادس | Sixth Floor'};
const types={shop:'محل تجاري',showroom:'معرض | Showroom',office:'مكتب إداري',restaurant:'مطعم / كافيه',clinic:'عيادة طبية'};
const intros=['فرصة جديدة لشركائنا من شركات التسويق العقاري.','اختيار اليوم من الوحدات المتاحة بمشروع كايرو بلازا.','أوفر اليوم لشركائنا في التسويق العقاري.','وحدة جديدة ضمن اختياراتنا اليومية لشركاء النجاح.','تفاصيل فرصة اليوم في كايرو بلازا لشركات البروكر.'];
const fmt=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const money=x=>fmt.format(x/100)+' جنيه',area=x=>fmt.format(x)+' م²';
const digest=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const pos=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const int=x=>Number.isSafeInteger(x)&&x>0;
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export function snapshot(u){
 if(u?.project!=='cairo-plaza'||u.status!=='AVAILABLE'||typeof u.code!=='string'||!u.code.trim()||!Object.hasOwn(floors,u.floor)||!Object.hasOwn(types,u.type)||!pos(u.area)||!int(u.pricePerMeterMinor)||!int(u.totalMinor)||typeof u.revision!=='string'||!u.revision)throw Error('Invalid or unavailable inventory');
 const p=u.plan;
 if(!p||typeof p.id!=='string'||!p.id||!Array.isArray(p.payments)||!p.payments.length||!p.payments.every(x=>x&&['down_payment','installment','delivery','other','maintenance'].includes(x.kind)&&int(x.amountMinor)&&(validDate(x.dueDate)||(x.kind==='maintenance'&&x.dueDate==='')))||p.payments.filter(x=>x.kind==='down_payment').length>1||p.payments.filter(x=>x.kind!=='maintenance').reduce((a,x)=>a+x.amountMinor,0)!==u.totalMinor)throw Error('Missing or inconsistent payment schedule');
 const outdoor=u.outdoorArea!=null||u.outdoorPricePerMeterMinor!=null;
 if(outdoor&&(!pos(u.outdoorArea)||!int(u.outdoorPricePerMeterMinor)))throw Error('Incomplete outdoor pricing');
 return {project:u.project,code:u.code,revision:u.revision,floor:u.floor,type:u.type,area:u.area,pricePerMeterMinor:u.pricePerMeterMinor,totalMinor:u.totalMinor,outdoorArea:u.outdoorArea??null,outdoorPricePerMeterMinor:u.outdoorPricePerMeterMinor??null,plan:{id:p.id,payments:p.payments.map(x=>({kind:x.kind,amountMinor:x.amountMinor,dueDate:x.dueDate}))}};
}
export function chooseUnit(units,history=[],date,{exclude=[],randomIndex=randomInt,smallestPerFloor=false}={}){
 if(!validDate(date))throw Error('Cairo date required');
 const valid=units.flatMap(u=>{try{return [{raw:u,s:snapshot(u)}]}catch{return []}});
 if(!valid.length)throw Error('No verified available units');
 const key=u=>JSON.stringify([u.floor,String(u.code).normalize('NFKC').trim().toUpperCase()]);
 const recent=new Set(history.filter(h=>h.date<=date&&Date.parse(date)-Date.parse(h.date)<30*86400000).map(key));
 const avoid=new Set(exclude.filter(u=>u.floor).map(key));
 const unknownFloor=new Set(exclude.filter(u=>!u.floor).map(u=>String(u.code).normalize('NFKC').trim().toUpperCase()));
 const candidates=valid.filter(u=>!recent.has(key(u.s))&&!avoid.has(key(u.s))&&!unknownFloor.has(u.s.code.normalize('NFKC').trim().toUpperCase()));
 if(!candidates.length)throw Error('No non-repeated available units');
 if(smallestPerFloor){
  // Take the smallest candidate for each floor, then give the least recently
  // featured floor its turn. Random selection remains available for manual drafts.
  const last=new Map();
  for(const row of [...history,...exclude]){
   if(row.floor&&row.date&&row.date<=date&&row.date>(last.get(row.floor)||''))last.set(row.floor,row.date);
  }
  const bySize=(a,b)=>a.s.area-b.s.area||a.s.code.localeCompare(b.s.code,'en',{numeric:true})||a.s.floor.localeCompare(b.s.floor);
  const floorPicks=new Map();
  for(const row of candidates){
   const current=floorPicks.get(row.s.floor);
   if(!current||bySize(row,current)<0)floorPicks.set(row.s.floor,row);
  }
  return [...floorPicks.values()].sort((a,b)=>(last.get(a.s.floor)||'').localeCompare(last.get(b.s.floor)||'')||bySize(a,b))[0].raw;
 }
 const index=randomIndex(candidates.length);
 if(!Number.isInteger(index)||index<0||index>=candidates.length)throw Error('Invalid random selection');
 return candidates[index].raw;
}
export function createCampaign(unit,date){
 if(!validDate(date))throw Error('Cairo date required');
 const s=snapshot(unit),p=s.plan.payments,down=p.find(x=>x.kind==='down_payment'),amounts=p.filter(x=>x.kind==='installment').map(x=>x.amountMinor);
 const intro=intros[Math.floor(Date.parse(date)/86400000)%intros.length];
 const lines=['🏢 CAIRO PLAZA | كايرو بلازا','',intro,'','🔶 الدور '+floors[s.floor],'','▪️ '+types[s.type],'- كود الوحدة: '+s.code+'.','- '+(s.outdoorArea?'المساحة الداخلية':'المساحة')+': '+area(s.area)+'.','- '+(s.outdoorArea?'سعر المتر الداخلي':'سعر المتر')+': '+money(s.pricePerMeterMinor)+'.',...(s.outdoorArea?['- المساحة الخارجية: '+area(s.outdoorArea)+'.','- سعر المتر الخارجي: '+money(s.outdoorPricePerMeterMinor)+'.']:[]),'- إجمالي السعر: '+money(s.totalMinor)+'.','','🔶 نظام السداد'+(planCaption(unit.plan)?' | '+planCaption(unit.plan):''),'','▪️ المقدم: '+money(down?.amountMinor??0)+'.'];
 if(amounts.length)lines.push('▪️ الأقساط: '+amounts.length+(unit.plan.installmentIntervalMonths===3?' قسط ربع سنوي — ':unit.plan.installmentIntervalMonths===1?' قسط شهري — ':' قسط — ')+(Math.min(...amounts)===Math.max(...amounts)?money(amounts[0]):'من '+money(Math.min(...amounts))+' إلى '+money(Math.max(...amounts)))+'.');
 for(const x of p.filter(x=>['delivery','other'].includes(x.kind)))lines.push('▪️ '+(x.kind==='delivery'?'دفعة الاستلام':'دفعة إضافية')+': '+money(x.amountMinor)+(x.dueDate?' ('+x.dueDate+')':'')+'.');
 return {date,code:s.code,floor:s.floor,snapshot:s,snapshotHash:digest(s),post:lines.join('\n')};
}
export function verifyOffer(campaign,offer,current){
 if(digest(snapshot(current))!==campaign.snapshotHash||offer?.snapshotHash!==campaign.snapshotHash||offer.contentType!=='application/pdf'||!(offer.bytes instanceof Uint8Array)||!Buffer.from(offer.bytes).subarray(0,5).equals(Buffer.from('%PDF-')))throw Error('Offer or current inventory differs from campaign; regenerate');
 return {post:campaign.post,pdf:offer.bytes};
}

const plural={shop:'محلات تجارية',showroom:'معارض | Showrooms',office:'مكاتب إدارية',restaurant:'مطاعم وكافيهات',clinic:'عيادات طبية'};
const range=(values,format)=>{const lo=Math.min(...values),hi=Math.max(...values);return lo===hi?format(lo):'من '+fmt.format(format===money?lo/100:lo)+' إلى '+format(hi);};
export function inventorySummary(units){
 const valid=units.flatMap(u=>{try{return [snapshot(u)]}catch{return []}});
 if(!valid.length)throw Error('No verified available inventory');
 const keys=new Set();
 for(const s of valid){const key=JSON.stringify([s.floor,s.code.normalize('NFKC').trim().toUpperCase()]);if(keys.has(key))throw Error('Ambiguous inventory identity');keys.add(key);}
 const lines=[];
 for(const [floor,label] of Object.entries(floors)){
  const rows=valid.filter(s=>s.floor===floor);if(!rows.length)continue;
  lines.push('📍 '+label);
  const caption=planCaption(units.find(u=>u.floor===floor)?.plan);if(caption)lines.push('💳 '+caption);
  for(const [type,title] of Object.entries(plural)){
   const group=rows.filter(s=>s.type===type);if(!group.length)continue;
   const indoor=group.filter(s=>!s.outdoorArea),outdoor=group.filter(s=>s.outdoorArea);
   lines.push('• '+title);
   if(indoor.length)lines.push('- المساحات: '+range(indoor.map(s=>s.area),area)+'.','- سعر المتر: '+range(indoor.map(s=>s.pricePerMeterMinor),money)+'.');
   if(outdoor.length)lines.push('- المساحات الداخلية: '+range(outdoor.map(s=>s.area),area)+'.','- المساحات الخارجية: '+range(outdoor.map(s=>s.outdoorArea),area)+'.','- سعر المتر الداخلي: '+range(outdoor.map(s=>s.pricePerMeterMinor),money)+'.','- سعر المتر الخارجي: '+range(outdoor.map(s=>s.outdoorPricePerMeterMinor),money)+'.');
  }
  lines.push('');
 }
 return lines.join('\n').trim();
}
export function createDailyCampaign(unit,date,units,generatedCopy){
 const c=createCampaign(unit,date),summary=inventorySummary(units),copy=generatedCopy||marketingCopy(date);
 const unitTitle='✨ وحدة اليوم | فرصة تعرضها على عميلك';
 const details=c.post.slice(c.post.indexOf('🔶 الدور '));
 return {...c,summaryHash:digest(summary),post:['🏢 CAIRO PLAZA | كايرو بلازا','',copy.opening,'','🏙️ اختيارات المساحات والأسعار حسب النشاط','',summary,'',unitTitle,details,'',copy.closing].join('\n')};
}
export function verifySummary(campaign,units){if(digest(inventorySummary(units))!==campaign.summaryHash)throw Error('Inventory summary changed; regenerate');}
