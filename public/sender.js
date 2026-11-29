(()=>{
 const $=id=>document.getElementById('sender-'+id),api='/api/sender-dashboard',pageSize=12;
 let data=null,running=false,page=1,settingsDirty=false;const drafts=new Map(),opened=new Set();
 const notice=text=>$('notice').textContent=text;
 const states={sent:'قبل واتساب الرسالة',retry:'إعادة بعد ٣٠ دقيقة',failed:'توقف التحقق بعد ٣ محاولات — راجع السبب',pending:'في الانتظار',preparing:'جاري التحقق',sending:'جاري الإرسال',uncertain:'نتيجة غير مؤكدة — راجع واتساب',expired:'انتهى اليوم'};
 async function post(body){const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.status||'failed');return d;}
 function element(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
 function input(type,value,label){const el=element('input');el.type=type;if(type==='checkbox')el.checked=value;else el.value=value;el.setAttribute('aria-label',label);return el;}
 function labeled(text,child){const label=element('label');label.append(child,document.createTextNode(text));return label;}
 function field(text,control){const box=element('div','field');box.append(element('label','',text),control);return box;}
 const normalize=value=>String(value||'').normalize('NFKC').toLocaleLowerCase('ar').replace(/[\u064b-\u065f\u0640]/g,'');
 function filtered(){if(!data)return [];const q=normalize($('search').value),filter=$('filter').value;return data.groups.filter(g=>{
  const subject=data.directory.find(w=>w.jid===g.jid)?.subject||'';
  const active=g.enabled&&g.permitted&&!g.paused;
  return normalize(g.name+' '+subject).includes(q)&&(filter==='all'||filter==='active'&&active||filter==='paused'&&!active||filter==='permission'&&!g.permitted||filter==='uncertain'&&g.today_status==='uncertain');
 });}
 function renderGroups(){
  if(!data)return;const groups=filtered(),pages=Math.max(1,Math.ceil(groups.length/pageSize));page=Math.min(page,pages);
  $('count').textContent=groups.length+' من '+data.groups.length+' جروب';$('page').textContent='صفحة '+page+' من '+pages;$('prev').disabled=page===1;$('next').disabled=page===pages;
  $('groups').replaceChildren();
  if(!groups.length){const empty=element('div','empty-state');empty.append(element('strong','',data.groups.length?'لا توجد نتائج مطابقة':'لا توجد جروبات في الدليل بعد'),element('span','',data.groups.length?'جرّب اسمًا آخر أو غيّر الفلتر.':'افتح تبويب الربط والمزامنة لاستيراد جروبات حسابك.'));$('groups').append(empty);return;}
  for(const g of groups.slice((page-1)*pageSize,page*pageSize)){
   const draft=drafts.get(g.id)||{jid:g.jid||null,paused:g.paused??true,enabled:g.enabled,permitted:g.permitted};
   const row=element('details','group-row');row.dataset.groupId=g.id;row.open=opened.has(g.id);row.addEventListener('toggle',()=>{if(row.open)opened.add(g.id);else opened.delete(g.id);});
   const summary=element('summary'),name=element('div');name.append(element('strong','group-name',g.name));const real=data.directory.find(w=>w.jid===g.jid)?.subject;if(real&&real!==g.name)name.append(element('span','group-subject',real));
   const active=g.enabled&&g.permitted&&!g.paused,meta=element('div','row-meta');meta.append(element('span','status-badge'+(g.today_status==='uncertain'?' warning':active?' active':''),g.today_status==='uncertain'?'راجع الإرسال':active?'مفعّل':'موقوف'),element('span','row-time','ضمن الطابور اليومي'),element('span','row-edit','إعدادات الجروب'));summary.append(name,meta);
   const form=element('div','group-form'),select=element('select');select.setAttribute('aria-label','جروب واتساب لـ '+g.name);
   for(const w of [{jid:'',subject:'— غير مربوط —'},...data.directory]){const opt=element('option','',w.subject);opt.value=w.jid;select.append(opt);}
   if(draft.jid&&!data.directory.some(w=>w.jid===draft.jid)){const opt=element('option','','الجروب السابق غير متاح الآن');opt.value=draft.jid;select.append(opt);}select.value=draft.jid||'';
   const pause=input('checkbox',draft.paused,'إيقاف '+g.name),enable=input('checkbox',draft.enabled,'تفعيل '+g.name),permit=input('checkbox',draft.permitted,'تصريح '+g.name);
   const controls=element('div','permission-controls');controls.append(labeled('تفعيل الجروب',enable),labeled('أؤكد أن الجروب يسمح بنشر العروض',permit),labeled('إيقاف الجدولة مؤقتًا',pause));
   const save=element('button','',drafts.has(g.id)?'حفظ التعديلات':'حفظ الجروب');
   const read=()=>({jid:select.value||null,paused:pause.checked,enabled:enable.checked,permitted:permit.checked});
   select.addEventListener('change',()=>{permit.checked=false;enable.checked=false;drafts.set(g.id,read());save.textContent='حفظ التعديلات';notice('تغيير الجروب يلغي تصريحه وتفعيله. احفظ الربط الجديد أولًا ثم أكد تصريح النشر له.');});
   form.addEventListener('input',()=>{drafts.set(g.id,read());save.textContent='حفظ التعديلات';});
   save.onclick=async()=>{save.disabled=true;try{await post({action:'group',groupId:g.id,...read()});drafts.delete(g.id);notice('تم حفظ إعدادات '+g.name);await load();renderGroups();}catch{notice('تعذر الحفظ؛ راجع الجروب وتصريح النشر وعدم ربطه باسم آخر.');}finally{save.disabled=false;}};
   const test=element('button','secondary','إرسال اختبار فعلي');test.disabled=!g.enabled||!g.permitted||!data.settings.manual_enabled||!data.linked;test.onclick=async()=>{test.disabled=true;try{await post({action:'test',groupId:g.id});notice('تم طلب اختبار لـ '+g.name+'؛ يخضع للفاصل والحد اليومي.');await load();}catch{notice('الاختبار متوقف أو هناك اختبار في الانتظار.');}finally{test.disabled=!g.enabled||!g.permitted||!data.settings.manual_enabled||!data.linked;}};
   const actions=element('div','group-actions');actions.append(save,test);const note=element('p','group-state-note','حملة اليوم: '+(states[g.today_status]||'لم يتم الإرسال')+' · آخر اختبار: '+(states[g.test_status]||'لا يوجد'));
   if(g.last_error)note.textContent+=' · سبب التوقف: '+g.last_error;
   form.append(field('جروب واتساب المرتبط',select),controls,note,actions);row.append(summary,form);$('groups').append(row);
  }
 }
 async function load(){
  if(running)return;running=true;
  try{
   const r=await fetch(api,{cache:'no-store'});if(r.status===401){$('panel').hidden=true;$('qr').hidden=true;$('qr').removeAttribute('src');return;}if(!r.ok)throw Error();data=await r.json();const d=data;$('panel').hidden=false;$('copy-state').textContent=d.copy?.detail==='verified_full_message'?'الرسالة كاملة من صياغة الذكاء الاصطناعي — آخر توليد ناجح.':'صياغة الرسالة بالكامل بالذكاء الاصطناعي؛ بانتظار توليد حملة بالنظام الجديد.';
   $('state').textContent=d.linked?'واتساب متصل · النشر التلقائي '+(d.settings.auto_enabled?'مفعل':'متوقف'):d.online?'خدمة الربط تعمل · واتساب غير متصل':'خدمة الربط متوقفة أو لا تستجيب';
   if(d.cloud?.last_run){
    if(!d.online)$('state').textContent='عامل GitHub · النشر التلقائي '+(d.settings.auto_enabled?'مفعل':'متوقف');
    $('state').textContent+=' · آخر تشغيل ناجح: '+(d.cloud.last_success?new Date(d.cloud.last_success).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'لا يوجد')+(d.cloud.mode==='dry-run'?' (فحص بدون إرسال)':'');
   }
   if(d.cloud?.stale)$('state').textContent+=' · تنبيه: مر أكثر من ٢٠ دقيقة بدون تشغيل ناجح أثناء وقت النشر؛ راجع GitHub Actions.';
   if(d.qr&&/^data:image\/png;base64,/.test(d.qr)){$('qr').src=d.qr;$('qr').hidden=false;}else{$('qr').hidden=true;$('qr').removeAttribute('src');}
   $('sync').textContent='الجروبات المتزامنة: '+d.directory.length+(d.sync?.pending?' · جاري طلب تحديث الأسماء':'')+(d.sync?.last_completed?' · آخر تحديث: '+new Date(d.sync.last_completed).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'');
   $('directory').replaceChildren();for(const w of d.directory)$('directory').append(element('p','',w.subject));$('import').disabled=!d.directory.length;
   if(!settingsDirty){$('auto').checked=d.settings.auto_enabled;$('manual').checked=d.settings.manual_enabled;$('min').value=d.settings.gap_min;$('max').value=d.settings.gap_max;$('limit').value=d.settings.daily_limit;}
   if(!$('groups').contains(document.activeElement))renderGroups();
  }catch{notice('تعذر تحديث البيانات. تحقق من الاتصال ثم أعد المحاولة.');}finally{running=false;}
 }
 $('settings-view').addEventListener('input',()=>{settingsDirty=true;$('save').textContent='حفظ التعديلات';});
 $('search').addEventListener('input',()=>{page=1;renderGroups();});$('filter').addEventListener('change',()=>{page=1;renderGroups();});
 $('prev').onclick=()=>{page--;renderGroups();};$('next').onclick=()=>{page++;renderGroups();};
 $('save').onclick=async()=>{const button=$('save');button.disabled=true;try{await post({action:'settings',auto:$('auto').checked,manual:$('manual').checked,min:Number($('min').value),max:Number($('max').value),limit:Number($('limit').value)});settingsDirty=false;button.textContent='حفظ إعدادات الإرسال';notice('تم حفظ إعدادات الإرسال');await load();}catch{notice('تعذر حفظ الإعدادات؛ راجع الفاصل والحد اليومي.');}finally{button.disabled=false;}};
 $('refresh').onclick=async()=>{try{await post({action:'refresh'});notice('تم طلب مزامنة أسماء الجروبات.');await load();}catch{notice('تعذر طلب المزامنة');}};
 $('import').onclick=async()=>{const button=$('import');button.disabled=true;try{const result=await post({action:'import-groups'});notice('تم استيراد '+result.imported+' جروب. الجروبات الجديدة موقوفة بدون تصريح إرسال.');await load();}catch{notice('تعذر استيراد الجروبات');}finally{button.disabled=false;}};
 load();setInterval(load,10000);
})();
