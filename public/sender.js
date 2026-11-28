(()=>{
 const $=id=>document.getElementById('sender-'+id);let dirty=false,running=false;
 const notice=text=>$('notice').textContent=text;
 const api='/api/sender-dashboard';
 async function post(body){const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.status||'failed');return d;}
 $('panel').addEventListener('input',()=>{dirty=true;});
 function input(type,value,label){const el=document.createElement('input');el.type=type;if(type==='checkbox')el.checked=value;else el.value=value;el.setAttribute('aria-label',label);return el;}
 function labeled(text,child){const label=document.createElement('label');label.append(child,document.createTextNode(text));return label;}
 const states={sent:'قبل واتساب الرسالة',retry:'تعذر التجهيز — إعادة بعد ٣٠ دقيقة',pending:'في الانتظار',preparing:'جاري التحقق',sending:'جاري الإرسال',uncertain:'النتيجة غير مؤكدة — راجع واتساب قبل أي إعادة',expired:'انتهى اليوم'};
 async function load(){
  if(running)return;running=true;
  try{
   const r=await fetch(api,{cache:'no-store'});if(r.status===401){$('panel').hidden=true;$('qr').hidden=true;$('qr').removeAttribute('src');return;}if(!r.ok)throw Error();const d=await r.json();$('panel').hidden=false;
   $('state').textContent=d.linked?'واتساب متصل — التلقائي '+(d.settings.auto_enabled?'مفعل':'متوقف'):d.online?'خدمة sender تعمل — واتساب غير متصل':'خدمة sender متوقفة أو لم ترسل نبضة منذ دقيقة';
   if(d.qr&&/^data:image\/png;base64,/.test(d.qr)){$('qr').src=d.qr;$('qr').hidden=false;}else{$('qr').hidden=true;$('qr').removeAttribute('src');}
   $('sync').textContent='عدد الجروبات المتزامنة: '+d.directory.length+(d.sync?.pending?' — جاري طلب تحديث الأسماء':'')+(d.sync?.last_completed?' — آخر تحديث: '+new Date(d.sync.last_completed).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'');
   $('directory').replaceChildren();for(const w of d.directory){const name=document.createElement('p');name.textContent=w.subject;$('directory').append(name);}
   $('import').disabled=!d.directory.length;
   // Polling never overwrites unsaved settings or a focused group control.
   if(dirty)return;
   $('auto').checked=d.settings.auto_enabled;$('manual').checked=d.settings.manual_enabled;$('min').value=d.settings.gap_min;$('max').value=d.settings.gap_max;$('limit').value=d.settings.daily_limit;
   $('groups').replaceChildren();
   for(const g of d.groups){
    const row=document.createElement('div');row.className='panel';const title=document.createElement('strong');title.textContent=g.name;
    const select=document.createElement('select');select.setAttribute('aria-label','جروب واتساب لـ '+g.name);
    for(const w of [{jid:'',subject:'— غير مربوط —'},...d.directory]){const opt=document.createElement('option');opt.value=w.jid;opt.textContent=w.subject;select.append(opt);}
    if(g.jid&&!d.directory.some(w=>w.jid===g.jid)){const opt=document.createElement('option');opt.value=g.jid;opt.textContent='الجروب السابق غير متاح الآن';select.append(opt);}select.value=g.jid||'';
    const time=input('time',g.daily_time?.slice(0,5)||'11:00','موعد '+g.name),pause=input('checkbox',g.paused??true,'إيقاف '+g.name),enable=input('checkbox',g.enabled,'تفعيل '+g.name),permit=input('checkbox',g.permitted,'تصريح '+g.name);
    const save=document.createElement('button');save.textContent='حفظ الربط والموعد';save.onclick=async()=>{save.disabled=true;try{await post({action:'group',groupId:g.id,jid:select.value||null,time:time.value,paused:pause.checked,enabled:enable.checked,permitted:permit.checked});dirty=false;notice('تم حفظ الجروب');await load();}catch{notice('تعذر الحفظ؛ تأكد من الجروب والتصريح، وعدم ربطه باسم آخر.');}finally{save.disabled=false;}};
    const test=document.createElement('button');test.textContent='إرسال اختبار فعلي';test.disabled=!g.enabled||!d.settings.manual_enabled||!d.linked;test.onclick=async()=>{test.disabled=true;try{await post({action:'test',groupId:g.id});notice('تمت إضافة اختبار إلى الطابور؛ يخضع للفاصل والحد اليومي.');}catch{notice('الاختبار متوقف أو هناك اختبار بالفعل في الانتظار.');}finally{test.disabled=false;}};
    const state=document.createElement('p');state.textContent='حملة اليوم: '+(states[g.today_status]||'لم يحن الإرسال أو غير مفعل')+' | آخر اختبار: '+(states[g.test_status]||'لا يوجد');
    row.append(title,select,time,labeled('تفعيل الجروب',enable),labeled('أؤكد أن الجروب يسمح بنشر العروض',permit),labeled('إيقاف الجدولة مؤقتًا',pause),save,test,state);$('groups').append(row);
   }
  }catch{notice('تعذر قراءة sender. تأكد من تطبيق migration 008 وتسجيل الدخول.');}finally{running=false;}
 }
 $('save').onclick=async()=>{try{await post({action:'settings',auto:$('auto').checked,manual:$('manual').checked,min:Number($('min').value),max:Number($('max').value),limit:Number($('limit').value)});dirty=false;notice('تم حفظ إعدادات الإرسال');await load();}catch{notice('تعذر حفظ الإعدادات؛ راجع الفاصل والحد اليومي.');}};
 $('refresh').onclick=async()=>{try{await post({action:'refresh'});notice('تم طلب تحديث الجروبات من sender.');}catch{notice('تعذر طلب التحديث');}};
 $('import').onclick=async()=>{const button=$('import');button.disabled=true;try{const result=await post({action:'import-groups'});dirty=false;notice('تم استيراد '+result.imported+' جروب. كل الجروبات الجديدة موقوفة بدون تصريح إرسال.');await load();}catch{notice('تعذر استيراد الجروبات');}finally{button.disabled=false;}};
 load();setInterval(load,10000);
})();
