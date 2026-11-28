import {createHash} from 'node:crypto';
import {createCampaign,inventorySummary} from './campaign.mjs';
import {planCaption} from './payment-policy.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// AI writes the prose and labels; numeric values stay bound to their verified field.
// AI owns the complete message, including structure, headings, prose and fact order.
export function messageFacts(unit,date,units){
 const c=createCampaign(unit,date),s=c.snapshot,fmt=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
 const money=n=>fmt.format(n/100)+' جنيه';
 const floorNames={basement:'البيزمنت',ground:'الأرضي',first:'الأول',second:'الثاني',third:'الثالث',fourth:'الرابع',fifth:'الخامس',sixth:'السادس'};
 const types={shop:'محل تجاري',showroom:'معرض',office:'مكتب إداري',restaurant:'مطعم أو كافيه',clinic:'عيادة طبية'};
 const facts=[];const add=(text,hint,context)=>facts.push({id:'U'+facts.length,text,hint,...(context?{context}:{})});
 add(types[s.type]+' في الدور '+floorNames[s.floor]+' بمشروع كايرو بلازا','هوية وحدة اليوم، ادمجها طبيعيًا في الكلام');
 add(s.code,'كود الوحدة، اكتب كود قبل الرمز','كود');
 add(fmt.format(s.area)+' م²',s.outdoorArea?'مساحة الوحدة الداخلية':'مساحة الوحدة','مساح|داخلي');
 add(money(s.pricePerMeterMinor),s.outdoorArea?'سعر المتر الداخلي':'سعر المتر','متر');
 if(s.outdoorArea){add(fmt.format(s.outdoorArea)+' م²','المساحة الخارجية','خارجي');add(money(s.outdoorPricePerMeterMinor),'سعر المتر الخارجي','متر|خارجي');}
 add(money(s.totalMinor),'إجمالي سعر الوحدة','إجمال|سعر الوحدة');
 add(money(s.plan.payments.find(p=>p.kind==='down_payment')?.amountMinor??0),'المقدم أو دفعة البداية','مقدم|دفعة');
 const amounts=s.plan.payments.filter(p=>p.kind==='installment').map(p=>p.amountMinor);
 if(amounts.length)add(amounts.length+(unit.plan.installmentIntervalMonths===3?' قسط ربع سنوي':unit.plan.installmentIntervalMonths===1?' قسط شهري':' قسط')+'، '+(Math.min(...amounts)===Math.max(...amounts)?'قيمة القسط '+money(amounts[0]):'قيمة القسط من '+money(Math.min(...amounts))+' إلى '+money(Math.max(...amounts))),'جملة الأقساط تتضمن العدد وقيمة القسط، لا تعيد تسميتها حول الرمز');
 const caption=planCaption(unit.plan);if(caption)add(caption,'وصف خطة السداد، عبارة كاملة لا تضف نسبة أو مدة من عندك');
 for(const p of s.plan.payments.filter(p=>p.kind==='delivery'||p.kind==='other'))add((p.kind==='delivery'?'دفعة الاستلام':'دفعة إضافية')+' '+money(p.amountMinor)+(p.dueDate?' بتاريخ '+p.dueDate:''),'دفعة إضافية مطلوبة في وصف السداد');
 const required=facts.map(f=>f.id);
 // Other inventory is context, never a mandatory pasted catalog.
 const summary=inventorySummary(units).split(/\n\n+/).filter(Boolean);
 for(const [i,text] of summary.entries())facts.push({id:'S'+i,text:text.replace(/\n/g,'؛ ').replace(/[📍💳•]/gu,'').replace(/- /g,'').replace(/؛ +/g,'؛ ').trim(),hint:'لمحة اختيارية فقط، يمكن حذفها؛ لا تضف أكثر من واحدة'});
 return {facts,required,hash:hash(facts)};
}
export function renderMessage(template,catalog){
 if(typeof template!=='string'||template.length<100||template.length>6000)throw Error('Invalid full AI message');
 const refs=[...template.matchAll(/\{\{([US]\d+)\}\}/g)].map(m=>m[1]);
 const plain=template.replace(/\{\{[US]\d+\}\}/g,'');
 const banned=/[\p{N}\p{Cf}]|[%٪<>{}]|https?:|www\.|@|صيانة|وديعة|تفاصيل جدول السداد حسب الأوفر المرفق|تواصلوا معنا لمراجعة الإتاحات|الأسعار والإتاحات قابلة للتحديث|يرجى التأكيد قبل الحجز|مضمون|ضمان|خصم|عائد|أرباح|ارباح|أرخص|ارخص|الأخير|الاخير|نفاد|لفترة محدودة|مواصفات مثالية|متميز|احجز|لعيادتك|التجمع|القاهرة الجديدة|موقع|جاهزي|جاهز|تشطيب|تسليم فوري/iu;
 let previousEnd=0;for(const m of template.matchAll(/\{\{([US]\d+)\}\}/g)){const fact=catalog.facts.find(f=>f.id===m[1]);if(fact?.context&&!new RegExp(fact.context,'u').test(template.slice(previousEnd,m.index).slice(-90)))throw Object.assign(Error('AI fact label differs from source'),{feedback:'اكتب المسمى الصحيح قبل الرمز '+m[1]+': '+fact.hint});previousEnd=m.index+m[0].length;}
 const known=new Map(catalog.facts.map(f=>[f.id,f.text]));
 if(banned.test(plain)||!/[\u0600-\u06ff]/u.test(plain)||refs.some(id=>!known.has(id))||new Set(refs).size!==refs.length||catalog.required.some(id=>!refs.includes(id))||refs.filter(id=>id.startsWith('S')).length>1)throw Error('AI message does not match verified facts');
 return template.replace(/\{\{([US]\d+)\}\}/g,(_,id)=>known.get(id));
}
export async function fullMessage(client,unit,date,units,draft){
 const catalog=messageFacts(unit,date,units);
 if(draft&&draft.factsHash!==catalog.hash)throw Error('AI message facts changed');
 if(draft)return {post:renderMessage(draft.template,catalog),messageEngine:'cloudflare_ai',messageDraft:draft};
 let correction;
 for(let attempt=0;attempt<3;attempt++){
  const template=await client.message(date,catalog,correction);
  try{return {post:renderMessage(template,catalog),messageEngine:'cloudflare_ai',messageDraft:{template,factsHash:catalog.hash}};}
  catch(error){if(attempt===2)throw error;correction={previous:template,feedback:error.feedback||'احذف أي أرقام مكتوبة خارج الرموز وأي ادعاء عن الموقع أو التجمع أو الجاهزية أو التشطيب أو العائد أو الصيانة. اذكر كل رمز مطلوب مرة واحدة دون نقص أو تكرار. لا تضف وصفًا واقعيًا ليس في الحقائق.'};}
 }
}
