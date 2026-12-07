export function workerError(error){
 const message=error?.message;
 const known=new Set(['whatsapp_connection_timeout','whatsapp_web_version_unavailable','session_invalid','worker_stopped','connection_control_changed','connection_command_failed','session_write_failed','whatsapp_state_write_failed','reconnect_failed']);
 if(known.has(message)||/^whatsapp_connection_closed_\d{3}$/.test(message||''))return message;
 if(error?.code==='ERR_OSSL_BAD_DECRYPT'||/authenticate data|Unsupported session encoding/.test(message||''))return 'session_decryption_failed';
 return 'worker_failed';
}
export function workerErrorLabel(code){
 const labels={whatsapp_web_version_unavailable:'تعذر التحقق من الإصدار الحالي لواتساب ويب قبل الاتصال',whatsapp_connection_timeout:'انتهت مهلة الاتصال بواتساب قبل بدء الإرسال',session_invalid:'جلسة واتساب تحتاج إعادة ربط',worker_stopped:'توقف العامل قبل إتمام العملية',connection_control_changed:'تغير طلب الربط أثناء التشغيل',connection_command_failed:'تعذر إتمام طلب الربط أو الفصل',session_write_failed:'تعذر حفظ جلسة واتساب',whatsapp_state_write_failed:'تعذر حفظ حالة الاتصال',reconnect_failed:'تعذرت إعادة الاتصال',session_decryption_failed:'تعذر فتح الجلسة المشفرة؛ راجع مفتاح الجلسة',worker_failed:'تعذر تشغيل العامل؛ راجع سجل التشغيل'};
 if(labels[code])return labels[code];
 const match=/^whatsapp_connection_closed_(\d{3})$/.exec(code||'');
 return match?'أغلق واتساب الاتصال قبل الإرسال (رمز '+match[1]+')':code?'تعذر تشغيل العامل':'';
}
