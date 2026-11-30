(()=>{
 const $=id=>document.getElementById('reports-'+id);
 const labels={sent:'تم الإرسال — قبله واتساب',failed:'فشل',uncertain:'نتيجة غير مؤكدة — تحتاج مراجعة',retry:'إعادة المحاولة',pending:'في الانتظار',expired:'انتهى اليوم دون إرسال',sending:'جاري الإرسال',preparing:'جاري فحص العرض',preflight_failed:'فشل فحص العرض أو الجروب',running:'جارٍ التشغيل',control_idle:'لا يوجد طلب ربط',idle:'لا يوجد إرسال مستحق',connected_probe:'نجح اختبار الاتصال بدون إرسال',dry_run_idle:'فحص بدون إرسال — لا توجد مهمة مستحقة',dry_run_due:'فحص بدون إرسال — توجد مهمة مستحقة',dry_run_controls:'فحص الربط بدون اتصال',send_disabled:'الإرسال مقفول',connection_disabled:'الاتصال مقفول',linked:'تم الربط',groups_refreshed:'تم تحديث الجروبات'};
 const errors={interrupted_after_network_start:'انقطع العامل بعد بدء الإرسال؛ لا يُعاد تلقائيًا لمنع التكرار',provider_result_unknown_do_not_resend:'واتساب لم يؤكد النتيجة؛ راجع الجروب قبل إعادة الإرسال',interrupted_preflight:'توقف فحص العرض قبل الإرسال'};
 const fmt=value=>value?new Date(value).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'—';
 const node=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
 let page=1,busy=false,refreshQueued=false,manualQueued=false;
 async function load({manual=false}={}){
  if(busy){refreshQueued=true;manualQueued=manualQueued||manual;return;}busy=true;$('refresh').disabled=true;$('notice').textContent='جاري تحميل التقارير…';
  try{
   const requestedScope=$('scope').value,q=new URLSearchParams({page:String(page),scope:requestedScope,status:$('status').value,search:$('search').value.trim()});if($('date').value)q.set('date',$('date').value);
   const r=await fetch('/api/delivery-reports?'+q,{cache:'no-store'});
   if(r.status===401){$('content').hidden=true;$('notice').textContent='سجل الدخول بحساب الإدارة لعرض تقارير الإرسال.';return;}
   if(!r.ok)throw Error();const d=await r.json();$('content').hidden=false;$('date').value=d.date;
   const scope=d.scope||requestedScope;
   $('scope-note').textContent=scope==='all'?'السجل والأعداد تشمل كل الجروبات، ومنها الموقوفة. ظهور سجل قديم لا يفعّل الإرسال.':scope==='inactive'?'السجل والأعداد تخص الجروبات الموقوفة حاليًا؛ لا تدخل في الإرسال التلقائي.':'السجل والأعداد تخص الجروبات المفعّلة حاليًا فقط. الجروبات المعطّلة أو الموقوفة مؤقتًا مخفية.';
   $('summary').replaceChildren();
   for(const [key,title] of [['sent','تم الإرسال'],['failed','فشل'],['retry','إعادة محاولة'],['pending','في الانتظار'],['uncertain','تحتاج مراجعة'],['expired','انتهى اليوم']]){
    const card=node('div','', 'report-stat');card.append(node('strong',String(d.summary.find(x=>x.status===key)?.count||0)),node('span',title));$('summary').append(card);
   }
   const rt=d.runtime,messages=[];
   if(!rt.connection_enabled)messages.push('الرقم مفصول أو طلب الربط قيد التنفيذ.');
   else if(!rt.session_ready)messages.push('جلسة واتساب تحتاج إعادة ربط.');
   if(!rt.auto_enabled)messages.push('الإرسال التلقائي مقفول من الإعدادات.');
   if(rt.error_label)messages.push(rt.error_label+'.');
   if(!rt.campaign_ready)messages.push('لا توجد حملة مجهزة لليوم الحالي.');
   if(rt.cloud_run_at&&Date.now()-new Date(rt.cloud_run_at)>20*60000&&rt.auto_enabled)messages.push('لم يبدأ تشغيل للعامل منذ أكثر من ٢٠ دقيقة.');
   $('diagnosis').textContent=messages.join(' ')||'الإعدادات جاهزة؛ راجع حالة كل جروب وتشغيلات العامل أدناه.';
   $('runtime').textContent='آخر اتصال ناجح: '+fmt(rt.last_connected_at)+' · آخر تشغيل: '+fmt(rt.cloud_run_at)+' · أقرب سماح بالإرسال: '+fmt(rt.next_send_at)+' · موعد البداية: '+rt.daily_time.slice(0,5)+' بتوقيت القاهرة · الفاصل: '+rt.gap_min+'–'+rt.gap_max+' دقيقة · الحد اليومي: '+rt.daily_limit;
   const openRows=new Set([...$('rows').querySelectorAll('.report-row[open]')].map(e=>e.dataset.jobId));const openPreviews=new Set([...$('rows').querySelectorAll('.report-row')].filter(e=>e.querySelector('.report-body details[open]')).map(e=>e.dataset.jobId));$('rows').replaceChildren();
   for(const row of d.rows){
    const box=node('details','', 'report-row'),head=node('summary','');box.dataset.jobId=row.id;box.open=openRows.has(row.id);
    head.append(node('strong',row.group_name),node('span',labels[row.status]||row.status,'status-badge'+(row.status==='sent'?' active':'')));
    const body=node('div','', 'report-body');
    if(row.group_active===false)body.append(node('p','هذا الجروب خارج الإرسال التلقائي حاليًا؛ المعروض سجل سابق.','report-reason'));
    if(row.campaign_mismatch)body.append(node('p','تنبيه: المحتوى الذي أُرسل مختلف عن الحملة المحفوظة لهذا اليوم. النص أدناه هو المحتوى المسجل وقت الإرسال.','report-reason'));
    if(row.campaign_name)body.append(node('p','الحملة: '+row.campaign_name));
    const reason=errors[row.error]||row.error||row.waiting_reason||'';
    body.append(node('p',(row.kind==='test'?'اختبار ربط':'حملة')+' · الوحدة: '+(row.unit_code||'—')+' · محاولات الشبكة: '+row.attempts+' · مرات فشل التحقق: '+row.preflight_failures),node('p','وقت الإرسال: '+fmt(row.sent_at)+' · آخر تحديث: '+fmt(row.updated_at)));
    if(reason)body.append(node('p',reason,'report-reason'));
    if(row.status==='retry')body.append(node('p','إعادة المحاولة بعد: '+fmt(row.retry_at)));
    if(row.message_id)body.append(node('p','مرجع الرسالة: '+row.message_id));
    const preview=node('details','');preview.open=openPreviews.has(row.id);preview.append(node('summary','عرض نص الرسالة'),node('pre',row.message||'لا يوجد نص محفوظ'));body.append(preview);
    for(const attempt of row.history)body.append(node('p',fmt(attempt.created_at)+' · '+(labels[attempt.status]||attempt.status)+(attempt.network_started?' · بدأ الاتصال للإرسال':' · قبل بدء الإرسال')));
    box.append(head,body);$('rows').append(box);
   }
   if(!d.rows.length)$('rows').append(node('p','لا توجد رسائل مطابقة للفلاتر.'));
   $('runs').replaceChildren();
   for(const run of d.runs){const line=node('div','', 'report-run');line.append(node('strong',fmt(run.started_at)+' · '+({send:'إرسال',manage:'إدارة الربط',probe:'اختبار الاتصال','dry-run':'فحص بدون إرسال',link:'ربط'}[run.mode]||run.mode)),node('p',run.reason||labels[run.result]||run.result));if(run.url){const a=node('a','تفاصيل التشغيل في GitHub');a.href=run.url;a.target='_blank';a.rel='noopener';line.append(a);}$('runs').append(line);}
   if(!d.runs.length)$('runs').append(node('p','لا توجد تشغيلات مسجلة لهذا التاريخ. بدأ تسجيل تفاصيل تشغيل العامل مع تحديث التقارير.'));
   $('page').textContent='صفحة '+d.page+' من '+d.pages+' · '+d.total+' نتيجة';$('prev').disabled=page===1;$('next').disabled=page>=d.pages;
   $('notice').textContent='آخر تحديث: '+fmt(new Date());if(manual)BrokerUI.notify('تم تحديث التقرير.');
  }catch{BrokerUI.message($('notice'),'تعذر تحميل التقارير. أعد المحاولة؛ البيانات السابقة محفوظة.',{quiet:!manual});}finally{busy=false;$('refresh').disabled=false;if(refreshQueued){const againManual=manualQueued;refreshQueued=false;manualQueued=false;load({manual:againManual});}}
 }
 $('refresh').onclick=async()=>{await load({manual:true});};$('apply').onclick=async()=>{page=1;await load({manual:true});};$('prev').onclick=async()=>{page--;await load();};$('next').onclick=async()=>{page++;await load();};
 $('scope').onchange=()=>{page=1;load();};
 BrokerUI.poll(load,{views:['reports'],interval:30000});
})();
