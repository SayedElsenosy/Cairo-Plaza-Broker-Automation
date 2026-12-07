import {formatWhatsAppPost} from './whatsapp-format.mjs';

const clean=(v,max=80)=>typeof v==='string'?v.replace(/[\p{Cc}\p{Cf}*_~`]/gu,'').trim().slice(0,max):'';
const numberValue=v=>typeof v==='number'?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)?Number(v):NaN;
const pos=v=>Number.isFinite(v)&&v>0;
const rtlNum=v=>'\u2066'+v+'\u2069';
const nf=(digits=0)=>new Intl.NumberFormat('en-EG',{minimumFractionDigits:digits,maximumFractionDigits:2});
const display=(v,digits=0)=>rtlNum(nf(digits).format(v));
const projectNames={'kawn':'Kawn','cairo-plaza':'كايرو بلازا','aqmar':'أقمار','nasa':'ناسا','vida':'فيدا'};
const kinds={
 clinic:['عيادة','بتدور لعميلك على عيادة بمساحة عملية؟ 🩺'],
 office:['مكتب إداري','بتدور لعميلك على مكتب يناسب شغله؟ 💼'],
 shop:['محل تجاري','عندك عميل بيدوّر على محل لنشاطه؟ 🏬'],
 showroom:['معرض','بتدور لعميلك على مساحة يعرض فيها منتجاته؟ 🏬'],
 apartment:['شقة','عندك عميل بيدوّر على شقة تناسبه؟ 🏡'],
 hotel:['وحدة فندقية','بتدور لعميلك على وحدة فندقية؟ 🏨'],
 restaurant:['مساحة لمطعم أو كافيه','بتدور لعميلك على مساحة لمطعم أو كافيه؟ ☕'],
 unit:['وحدة','عندك عميل بيدوّر على اختيار جديد؟ 🏢'],
};
function kind(v){
 const type=clean(v).toLowerCase();
 if(/clinic|medical|عياد/.test(type))return 'clinic';
 if(/office|إداري|اداري|مكتب/.test(type))return 'office';
 if(/showroom|معرض/.test(type))return 'showroom';
 if(/restaurant|caf[eé]|مطعم|كافيه/.test(type))return 'restaurant';
 if(/hotel|فندق/.test(type))return 'hotel';
 if(/apartment|شقة|شقق/.test(type))return 'apartment';
 if(/shop|retail|commercial|محل/.test(type))return 'shop';
 return 'unit';
}
const levels=['الأرضي','الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر'];
function floorLabel(v){
 const raw=clean(v,24).toLowerCase();
 if(/^(ground|g|gf|الأرضي|أرضي)$/.test(raw))return 'في الدور الأرضي';
 if(/^(basement|b|-1|البيزمنت)$/.test(raw))return 'في البيزمنت';
 const n=/^(\d{1,2})$/.exec(raw)||/^(?:\d{1,2}\s*-\s*)?(\d{1,2})(?:st|nd|rd|th)$/.exec(raw);
 const label=n?levels[Number(n[1])]:undefined;
 return label?'في الدور '+label:'';
}
// The signed quote still supplies the PDF, campaign identity and audit source.
// This transforms only the accompanying caption, never the reviewed post or payment values.
export function composeAutomaticCaption(snapshot){
 const project=clean(snapshot?.projectName)||projectNames[snapshot?.project];
 const area=numberValue(snapshot?.area);
 if(!project||!pos(area))return null;
 const [label,hook]=kinds[kind(snapshot?.type)];
 const floor=floorLabel(snapshot.floor);
 const plan=snapshot.plan??{};
 const down=numberValue(plan.downPayment??(Number.isSafeInteger(plan.payments?.find(x=>x.kind==='down_payment')?.amountMinor)
  ?plan.payments.find(x=>x.kind==='down_payment').amountMinor/100:undefined));
 const n=numberValue(plan.months);
 const term=Number.isSafeInteger(n)&&n>0?(n%12===0?display(n/12)+' سنين':display(n)+' شهر'):'';
 const lead='في *'+project+'*، '+label+' *'+display(area)+' م²*'+(floor?' '+floor:'');
 const pay=[pos(down)?'مقدم *'+display(down,Number.isInteger(down)?0:2)+' جنيه*':'',term?'تقسيط على *'+term+'*':''].filter(Boolean).join(' و');
 return '*'+hook+'*\n'+lead+(pay?'، '+pay:'')+'.\n\n📎 افتح الأوفر المرفق وشوف إجمالي السعر وجدول الأقساط قبل ما تعرضه على عميلك.';
}

export function deliveryCaption(campaign){
 return campaign.caption??formatWhatsAppPost(campaign.post);
}
