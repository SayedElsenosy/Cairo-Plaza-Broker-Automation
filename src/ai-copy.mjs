import {marketingCopy} from './marketing-copy.mjs';
// Existing authenticated offer service AI, or explicitly enabled local inference.
// No borrowed credentials, new provider subscription or automatic paid upgrade.
export function validCopy(c){
 const line=s=>typeof s==='string'&&s.length>=20&&s.length<=240&&/[\u0600-\u06ff]/u.test(s)&&!/[\d\u0660-\u0669\u06f0-\u06f9%٪<>\n\r]/u.test(s)&&!/(https?|www|جنيه|سعر|أسعار|مقدم|قسط|أقساط|تقسيط|شهر|سنوات|صيانة|وديعة|مضمون|ضمان|خصم|عائد|أرباح|آخر فرصة|تفاصيل جدول السداد|تواصلوا معنا لمراجعة الإتاحات|يرجى التأكيد قبل الحجز)/iu.test(s);
 return Boolean(c&&line(c.opening)&&line(c.closing));
}
export async function campaignCopy(date,{env=process.env,fetchImpl=fetch,client}={}){
 const fallback=reason=>({copy:marketingCopy(date),engine:'template',reason});
 if(env.LOCAL_AI_ENABLED!=='true'){
  if(!client?.marketing)return fallback('not_configured');
  try{const copy=await client.marketing(date);if(!validCopy(copy))return fallback('invalid_output');return {copy:{opening:copy.opening,closing:copy.closing},engine:'cloudflare_ai',reason:'verified_response'};}catch{return fallback('unavailable');}
 }
 if(typeof env.LOCAL_AI_MODEL!=='string'||!env.LOCAL_AI_MODEL.trim())return fallback('missing_model');
 try{
 const r=await fetchImpl('http://127.0.0.1:11434/api/generate',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(35000),body:JSON.stringify({model:env.LOCAL_AI_MODEL,stream:false,keep_alive:'1m',format:{type:'object',properties:{opening:{type:'string'},closing:{type:'string'}},required:['opening','closing'],additionalProperties:false},system:'أنت كاتب تسويق عقاري مصري. اكتب افتتاحية جذابة ورسالة دعوة للتواصل فقط لشركات البروكر عن كايرو بلازا. لا تضف أي أسعار أو أرقام أو مدد أو خطط سداد أو مواصفات للمشروع أو وعود أو ضمانات أو ندرة أو خصومات أو تحذيرات أو صيانة. لا تكرر نموذجًا جاهزًا. كل عبارة جملة قصيرة واحدة بين عشرين ومائتي حرف. أرجع JSON بمفتاحي opening وclosing فقط.',prompt:'اكتب صياغة جديدة تخاطب احتياج عميل البروكر، ودعوة ترسل النشاط والمساحة المطلوبة. تاريخ التحرير: '+date,options:{temperature:0.85,num_predict:220}})});
 if(!r.ok)return fallback('unavailable');const result=await r.json();if(result.done!==true)return fallback('invalid_output');const copy=JSON.parse(result.response);if(!validCopy(copy))return fallback('invalid_output');return {copy:{opening:copy.opening,closing:copy.closing},engine:'local_ai',reason:'verified_response'};
 }catch{return fallback('unavailable');}
}
