import {createHash} from 'node:crypto';
import {createCampaign} from './campaign.mjs';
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
 add(types[s.type],'نوع الوحدة فقط، استخدم الرمز بدل كتابة نوع الوحدة بنفسك');
 add(floorNames[s.floor],'اسم الدور فقط، اكتب كلمة الدور قبل الرمز','دور|طابق');
 add('كايرو بلازا','اسم المشروع فقط');facts.at(-1).repeatable=true;
 add(s.code,'كود الوحدة، اكتب كود قبل الرمز','كود|رمز|رقم|الوحدة');
 add(fmt.format(s.area)+' م²',s.outdoorArea?'مساحة الوحدة الداخلية':'مساحة الوحدة','مساح|مسطح|داخلي');
 add(money(s.pricePerMeterMinor),s.outdoorArea?'سعر المتر الداخلي':'سعر المتر','متر');
 if(s.outdoorArea){add(fmt.format(s.outdoorArea)+' م²','المساحة الخارجية','خارجي');add(money(s.outdoorPricePerMeterMinor),'سعر المتر الخارجي','متر|خارجي');}
 add(money(s.totalMinor),'إجمالي سعر الوحدة','إجمال|اجمال|سعر الوحدة|قيمة الوحدة|سعرها|القيمة الكلية');
 add(money(s.plan.payments.find(p=>p.kind==='down_payment')?.amountMinor??0),'المقدم أو دفعة البداية','مقدم|دفعة|أولى|أولية|بداية|ابتدائي|تبدأ بدفع');
 const amounts=s.plan.payments.filter(p=>p.kind==='installment').map(p=>p.amountMinor);
 if(amounts.length)add(amounts.length+(unit.plan.installmentIntervalMonths===3?' قسط ربع سنوي':unit.plan.installmentIntervalMonths===1?' قسط شهري':' قسط')+'، '+(Math.min(...amounts)===Math.max(...amounts)?'قيمة القسط '+money(amounts[0]):'قيمة القسط من '+money(Math.min(...amounts))+' إلى '+money(Math.max(...amounts))),'جملة الأقساط تتضمن العدد وقيمة القسط، لا تعيد تسميتها حول الرمز');
 const caption=planCaption(unit.plan);if(caption){add(unit.plan.months===80?'80 شهرًا':'5 سنوات','مدة التقسيط فقط، اكتب تقسيط أو سداد على قبل الرمز','تقسيط|سداد|على|مدة|خلال|نظام');if(unit.plan.months===60)add('5%','نسبة المقدم، اكتب مقدم قبل الرمز','مقدم');}
 for(const p of s.plan.payments.filter(p=>p.kind==='delivery'||p.kind==='other'))add((p.kind==='delivery'?'دفعة الاستلام':'دفعة إضافية')+' '+money(p.amountMinor)+(p.dueDate?' بتاريخ '+p.dueDate:''),'دفعة إضافية مطلوبة في وصف السداد');
 const required=facts.map(f=>f.id);
 return {facts,required,hash:hash(facts)};
}
export function renderMessage(template,catalog){
 if(typeof template!=='string'||template.length<100||template.length>6000)throw Error('Invalid full AI message');
 const refs=[...template.matchAll(/\{\{([US]\d+)\}\}/g)].map(m=>m[1]);
 const plain=template.replace(/\{\{[US]\d+\}\}/g,'');
 const banned=/[\p{N}\p{Cf}]|[%٪<>{}]|https?:|www\.|@|صيانة|وديعة|تفاصيل جدول السداد حسب الأوفر المرفق|تواصلوا معنا لمراجعة الإتاحات|الأسعار والإتاحات قابلة للتحديث|يرجى التأكيد قبل الحجز|مضمون|ضمان|خصم|عائد|أرباح|ارباح|أرخص|ارخص|الأخير|الاخير|نفاد|لفترة محدودة|مواصفات مثالية|متميز|احجز|عميلك|عميلكم|عملائك|عملائكم|لعملاء|عملاء حضرتك|البروكر|بروكر|شركاء النجاح|شركائنا|التجمع|القاهرة الجديدة|موقع|جاهزي|جاهز|تشطيب|تسليم فوري|هادي|هادئ|هدوء|حيوي/iu;
 const deposit=f=>f&&(f.hint==='المقدم أو دفعة البداية'||f.hint.startsWith('نسبة المقدم'));
 let previousEnd=0,previousFact;
 for(const m of template.matchAll(/\{\{([US]\d+)\}\}/g)){
  const fact=catalog.facts.find(f=>f.id===m[1]);
  const between=template.slice(previousEnd,m.index).slice(-90).normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0640]/g,'');
  // A percentage and its amount can share one explicit deposit label, without
  // accepting a total/area/rate label or transferring context across other facts.
  const sharedDeposit=deposit(fact)&&deposit(previousFact)&&/^[\s،,؛:().—–-]*(?:(?:و?ب?نسبة|و?بقيمة|وقيمته|قيمته|أي|يعادل)\s*)?[\s،,؛:().—–-]*$/u.test(between);
  const naturalFloor=fact?.hint.startsWith('اسم الدور')&&/(?:^|\s)في\s*$/u.test(between);
  if(fact?.context&&!new RegExp(fact.context,'u').test(between)&&!sharedDeposit&&!naturalFloor)throw Object.assign(Error('AI fact label differs from source'),{feedback:'اكتب المسمى الصحيح قبل الرمز '+m[1]+': '+fact.hint});
  previousEnd=m.index+m[0].length;previousFact=fact;
 }

 const identity=catalog.facts.find(f=>f.id==='U0'),slot=template.indexOf('{{U0}}'),typeWords={'عيادة طبية':/(?:عيادتك(?: الطبية)?|عيادة طبية)\s*$/u,'محل تجاري':/(?:محلك|محل تجاري)\s*$/u,'معرض':/معرضك?\s*$/u,'مكتب إداري':/(?:مكتبك|مكتب إداري)\s*$/u,'مطعم أو كافيه':/(?:مطعمك|كافيه)\s*$/u};
 if(slot>=0&&typeWords[identity.text]?.test(template.slice(Math.max(0,slot-28),slot)))throw Object.assign(Error('Repeated unit type'),{feedback:'احذف الكلمات التي تكرر نوع الوحدة بجوار الرمز U0. استخدم الرمز وحده مكان نوع الوحدة؛ لا تكتب عيادتك أو عيادة أو مكتبك أو معرضك ثم الرمز بجوارها.'});

 const known=new Map(catalog.facts.map(f=>[f.id,f.text])),once=refs.filter(id=>!catalog.facts.find(f=>f.id===id)?.repeatable);
 const unsupported=banned.exec(plain);if(unsupported)throw Object.assign(Error('Unsupported AI claim'),{feedback:'احذف هذا النص غير المسموح به: '+unsupported[0]+'. التزم بالحقائق فقط، وخاطب المشتري نفسه. لا تصف هدوء المكان أو موقعه أو جاهزيته لأن هذه المعلومات غير متاحة.'});
 if(!/[\u0600-\u06ff]/u.test(plain)||refs.some(id=>!known.has(id))||new Set(once).size!==once.length||catalog.required.some(id=>!refs.includes(id))||refs.filter(id=>id.startsWith('S')).length>1)throw Error('AI message does not match verified facts');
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
  catch(error){if(attempt===2)throw error;correction={previous:template,feedback:error.feedback||'خاطب المشتري نفسه مباشرة، ولا تذكر عميلك أو عملائك أو البروكر. احذف أي أرقام مكتوبة خارج الرموز وأي ادعاء عن الموقع أو التجمع أو الجاهزية أو التشطيب أو العائد أو الصيانة. اذكر كل رمز مطلوب مرة واحدة دون نقص أو تكرار. لا تضف وصفًا واقعيًا ليس في الحقائق.'};}
 }
}
