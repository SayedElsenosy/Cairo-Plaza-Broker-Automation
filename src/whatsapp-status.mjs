export function whatsappStatus(wa,online,control){
 const pending=control&&!control.done_at;
 if(pending)return control.kind==='disconnect'
  ?{status:'disconnecting',label:'جارٍ فصل الرقم عن المشروع',description:'طلب الفصل قيد التنفيذ. الإرسال متوقف.'}
  :{status:'linking',label:'جارٍ ربط الرقم',description:'تابع الرمز هنا وامسحه من الأجهزة المرتبطة عند ظهوره.'};
 if(!wa.connection_enabled)return {status:'disconnected',label:'الرقم مفصول عن المشروع',description:'اضغط توليد QR جديد عندما تريد ربطه بالمشروع.'};
 if(!wa.session_ready)return {status:'needs_link',label:'جلسة الرقم تحتاج ربطًا',description:'اضغط توليد QR جديد، ثم امسحه من الأجهزة المرتبطة في واتساب.'};
 if(online&&wa.linked)return {status:'connected',label:'جلسة الرقم محفوظة · عامل الإرسال متصل الآن',description:'عامل الإرسال متصل بواتساب حاليًا. بعد انتهاء التشغيل يُغلق الاتصال وتظل الجلسة محفوظة.'};
 const error=wa.cloud_error||'';
 if(wa.cloud_result==='failed'&&(/^(whatsapp_connection_timeout|session_invalid|session_decryption_failed|reconnect_failed)$/.test(error)||/^whatsapp_connection_closed_\d{3}$/.test(error))){
  return {status:'connection_error',label:'جلسة الرقم محفوظة · تعذر اتصال عامل الإرسال',description:error==='whatsapp_connection_timeout'?'آخر محاولة اتصال للعامل انتهت بمهلة انتظار. وجود الجهاز ضمن الأجهزة المرتبطة على موبايلك لا يعني أن العامل متصل الآن. لا تحتاج لتوليد QR لمجرد انتهاء المهلة.':'تعذر استخدام الجلسة في آخر تشغيل. راجع سبب الفشل في تقارير الإرسال قبل إعادة الربط.'};
 }
 if(online&&['connecting','cloud_connecting','disconnected'].includes(wa.detail))return {status:'connecting',label:'جلسة الرقم محفوظة · جارٍ اتصال عامل الإرسال',description:'العامل يحاول الاتصال بواتساب باستخدام الجلسة المحفوظة.'};
 return {status:'idle',label:'جلسة الرقم محفوظة · العامل في الانتظار',description:'العامل يتصل بواتساب عند وجود إرسال مستحق، ثم يغلق الاتصال بعد التشغيل. لا يحتاج QR جديدًا في كل مرة.'};
}
