(()=>{
 const $=id=>document.getElementById('sender-'+id),api='/api/sender-dashboard',pageSize=12;
 let data=null,loading=null,refreshAgain=false,page=1,settingsDirty=false,savingGroups=false,connectionBusy=false,lastDirectoryKey='';const drafts=new Map(),opened=new Set();
 const notice=(text,options)=>BrokerUI.message($('notice'),text,options);
 const states={sent:'قبل واتساب الرسالة',retry:'إعادة بعد ٣٠ دقيقة',failed:'توقف التحقق بعد ٣ محاولات — راجع السبب',pending:'في الانتظار',preparing:'جاري التحقق',sending:'جاري الإرسال',uncertain:'نتيجة غير مؤكدة — راجع واتساب',expired:'انتهى اليوم'};
 async function post(body){const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.status||'failed');return d;}
 function element(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
 function input(type,value,label){const el=element('input');el.type=type;if(type==='checkbox')el.checked=value;else el.value=value;el.setAttribute('aria-label',label);return el;}
 function labeled(text,child){const label=element('label');label.append(child,document.createTextNode(text));return label;}
 function field(text,control){const box=element('div','field');box.append(element('label','',text),control);return box;}
 const normalize=value=>String(value||'').normalize('NFKC').toLocaleLowerCase('ar').replace(/[\u064b-\u065f\u0640]/g,'');
 const savedGroup=g=>({jid:g.jid||null,paused:g.paused??true,enabled:g.enabled,permitted:g.permitted});
 const effective=g=>drafts.get(g.id)||savedGroup(g);
 const publishable=g=>Boolean(g.enabled&&g.permitted&&!g.paused);
 function eligible(){return (data?.groups||[]).filter(g=>{const d=effective(g);return d.jid===g.jid&&data.directory.some(w=>w.jid===d.jid);});}
 function bulkState(){
  const groups=eligible(),selected=groups.filter(g=>publishable(effective(g))).length;
  $('select-all').checked=groups.length>0&&selected===groups.length;$('select-all').indeterminate=selected>0&&selected<groups.length;
  $('select-all').disabled=!groups.length||savingGroups;
  $('selection').textContent=selected+' من '+groups.length+' محدد'+(drafts.size?' · '+drafts.size+' تعديل غير محفوظ':'');
  $('save-groups').disabled=!drafts.size||savingGroups;$('discard-groups').disabled=!drafts.size||savingGroups;
 }
 function remember(g,value){drafts.set(g.id,value);bulkState();}
 function filtered(){if(!data)return [];const q=normalize($('search').value),filter=$('filter').value;return data.groups.filter(g=>{
  const subject=data.directory.find(w=>w.jid===g.jid)?.subject||'';
  const active=g.enabled&&g.permitted&&!g.paused;
  return normalize(g.name+' '+subject).includes(q)&&(filter==='all'||filter==='active'&&active||filter==='paused'&&!active||filter==='permission'&&!g.permitted||filter==='uncertain'&&g.today_status==='uncertain');
 });}
 function renderGroups(){
  if(!data)return;bulkState();const groups=filtered(),pages=Math.max(1,Math.ceil(groups.length/pageSize));page=Math.min(page,pages);
  $('count').textContent=groups.length+' من '+data.groups.length+' جروب';$('page').textContent='صفحة '+page+' من '+pages;$('prev').disabled=page===1;$('next').disabled=page===pages;
  $('groups').replaceChildren();
  if(!groups.length){const empty=element('div','empty-state');empty.append(element('strong','',data.groups.length?'لا توجد نتائج مطابقة':'لا توجد جروبات في الدليل بعد'),element('span','',data.groups.length?'جرّب اسمًا آخر أو غيّر الفلتر.':'افتح تبويب الربط والمزامنة لاستيراد جروبات حسابك.'));$('groups').append(empty);return;}
  for(const g of groups.slice((page-1)*pageSize,page*pageSize)){
   const draft=effective(g);
   const row=element('details','group-row');row.dataset.groupId=g.id;row.open=opened.has(g.id);row.addEventListener('toggle',()=>{if(row.open)opened.add(g.id);else opened.delete(g.id);});
   const summary=element('summary'),name=element('div');name.append(element('strong','group-name',g.name));const real=data.directory.find(w=>w.jid===g.jid)?.subject;if(real&&real!==g.name)name.append(element('span','group-subject',real));
   const active=g.enabled&&g.permitted&&!g.paused,meta=element('div','row-meta');meta.append(element('span','status-badge'+(g.today_status==='uncertain'?' warning':active?' active':''),g.today_status==='uncertain'?'راجع الإرسال':active?'مفعّل':'موقوف'),element('span','row-time','ضمن الطابور اليومي'),element('span','row-edit','إعدادات الجروب'));
   const heading=element('div','group-heading'),pause=element('button','group-pause');
   pause.type='button';pause.setAttribute('role','switch');pause.setAttribute('aria-label','إيقاف الجدولة مؤقتًا لـ '+g.name);
   const track=element('span','switch-track');track.setAttribute('aria-hidden','true');const pauseLabel=element('span');
   const showPause=()=>{pause.setAttribute('aria-checked',String(draft.paused));pauseLabel.textContent=draft.paused?'موقوف مؤقتًا':'إيقاف مؤقت';};
   pause.append(track,pauseLabel);showPause();heading.append(name,pause);summary.append(heading,meta);
   const form=element('div','group-form'),select=element('select');select.setAttribute('aria-label','جروب واتساب لـ '+g.name);
   for(const w of [{jid:'',subject:'— غير مربوط —'},...data.directory]){const opt=element('option','',w.subject);opt.value=w.jid;select.append(opt);}
   if(draft.jid&&!data.directory.some(w=>w.jid===draft.jid)){const opt=element('option','','الجروب السابق غير متاح الآن');opt.value=draft.jid;select.append(opt);}select.value=draft.jid||'';
   const enable=input('checkbox',draft.enabled,'تفعيل '+g.name),permit=input('checkbox',draft.permitted,'تصريح '+g.name);
   const controls=element('div','permission-controls');controls.append(labeled('تفعيل الجروب',enable),labeled('أؤكد أن الجروب يسمح بنشر العروض',permit));
   const save=element('button','',drafts.has(g.id)?'حفظ التعديلات':'حفظ الجروب');
   const read=()=>({jid:select.value||null,paused:draft.paused,enabled:enable.checked,permitted:permit.checked});
   const dirty=()=>{remember(g,read());save.textContent='حفظ التعديلات';};
   pause.onclick=event=>{event.preventDefault();event.stopPropagation();draft.paused=!draft.paused;showPause();dirty();notice('تغيير الإيقاف المؤقت غير محفوظ؛ اضغط حفظ التحديد لتطبيقه.');};
   select.addEventListener('change',()=>{permit.checked=false;enable.checked=false;dirty();notice('تغيير الجروب يلغي تصريحه وتفعيله. احفظ الربط الجديد أولًا ثم أكد تصريح النشر له.');});
   form.addEventListener('input',event=>{if(event.target===permit&&!permit.checked)enable.checked=false;dirty();});
   save.onclick=async()=>{save.disabled=true;try{await post({action:'group',groupId:g.id,...read()});drafts.delete(g.id);notice('تم حفظ إعدادات '+g.name);await load();renderGroups();}catch{notice('تعذر الحفظ؛ راجع الجروب وتصريح النشر وعدم ربطه باسم آخر.');}finally{save.disabled=false;}};
   const test=element('button','secondary','إرسال اختبار فعلي');test.disabled=!g.enabled||!g.permitted||!data.settings.manual_enabled||!data.linked;test.onclick=async()=>{test.disabled=true;try{await post({action:'test',groupId:g.id});notice('تم طلب اختبار لـ '+g.name+'؛ يخضع للفاصل والحد اليومي.');await load();}catch{notice('الاختبار متوقف أو هناك اختبار في الانتظار.');}finally{test.disabled=!g.enabled||!g.permitted||!data.settings.manual_enabled||!data.linked;}};
   const actions=element('div','group-actions');actions.append(save,test);const note=element('p','group-state-note','حملة اليوم: '+(states[g.today_status]||'لم يتم الإرسال')+' · آخر اختبار: '+(states[g.test_status]||'لا يوجد'));
   if(g.last_error)note.textContent+=' · سبب التوقف: '+g.last_error;
   form.append(field('جروب واتساب المرتبط',select),controls,note,actions);row.append(summary,form);$('groups').append(row);
   if(savingGroups)row.querySelectorAll('input,select,button').forEach(control=>{control.disabled=true;});
  }
 }
 function load(){
  refreshAgain=true;if(loading)return loading;
  loading=(async()=>{do{refreshAgain=false;await fetchState();}while(refreshAgain);})().finally(()=>{loading=null;});return loading;
 }
 async function fetchState(){
  try{
   const r=await fetch(api,{cache:'no-store'});if(r.status===401){$('panel').hidden=true;$('qr').hidden=true;$('qr').removeAttribute('src');return;}if(!r.ok)throw Error();data=await r.json();const d=data;$('panel').hidden=false;$('copy-state').textContent=d.copy?.detail==='verified_full_message'?'الرسالة كاملة من صياغة الذكاء الاصطناعي — آخر توليد ناجح.':'صياغة الرسالة بالكامل بالذكاء الاصطناعي؛ بانتظار توليد حملة بالنظام الجديد.';
   $('state').textContent=d.linked?'واتساب متصل · النشر التلقائي '+(d.settings.auto_enabled?'مفعل':'متوقف'):d.online?'خدمة الربط تعمل · واتساب غير متصل':'خدمة الربط متوقفة أو لا تستجيب';
   if(d.cloud?.last_run){
    if(!d.online)$('state').textContent='عامل GitHub · النشر التلقائي '+(d.settings.auto_enabled?'مفعل':'متوقف');
    $('state').textContent+=' · آخر تشغيل ناجح: '+(d.cloud.last_success?new Date(d.cloud.last_success).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'لا يوجد')+(d.cloud.mode==='dry-run'?' (فحص بدون إرسال)':'');
   }
   if(d.cloud?.stale)$('state').textContent+=' · تنبيه: مر أكثر من ٢٠ دقيقة بدون تشغيل ناجح أثناء وقت النشر؛ راجع GitHub Actions.';
   const connection=d.connection,command=connection?.control,pending=command&&!command.done_at;
   $('state').dataset.autoEnabled=String(d.settings.auto_enabled);
   $('state').dataset.connectionState=connection?.status||(d.linked?'connected':connection?.session_ready&&connection.enabled?'idle':connection&&!connection.enabled?'disconnected':'needs_link');
   if(connection){
    if(!connection.enabled)$('state').textContent=pending?'الإرسال متوقف · طلب '+(command.kind==='link'?'ربط جديد':'فصل الرقم')+' قيد التنفيذ':'الرقم مفصول عن المشروع · الإرسال متوقف';
    else if(connection.session_ready&&!d.online)$('state').textContent='جلسة الرقم محفوظة · '+$('state').textContent;
    else if(!connection.session_ready)$('state').textContent=pending?'الإرسال متوقف · جارٍ ربط الرقم':'جلسة الرقم تحتاج ربطًا · اضغط توليد QR جديد';
    if(connection.label){
     $('state').textContent=connection.label+' · النشر التلقائي '+(d.settings.auto_enabled?'مفعل':'متوقف');
     if(connection.last_connected_at)$('state').textContent+=' · آخر اتصال ناجح بواتساب: '+new Date(connection.last_connected_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'});
     if(d.cloud?.stale)$('state').textContent+=' · تنبيه: تشغيل العامل متأخر؛ راجع تقارير الإرسال.';
    }
    if(pending)$('connection-notice').textContent=command.result==='failed'?'تعذر الاتصال؛ اضغط متابعة الربط لإعادة المحاولة.':command.result==='waiting_scan'?'امسح QR من واتساب ← الأجهزة المرتبطة ← ربط جهاز.':command.result==='starting'?'بدأ طلب التشغيل الآن؛ انتظر تجهيز الاتصال وظهور QR.':command.result==='processing'?'جارٍ تجهيز اتصال واتساب…':'الطلب محفوظ؛ اضغط متابعة الربط لبدء التشغيل الآن. الإرسال مقفول.';
    else if(command?.result==='failed')$('connection-notice').textContent='توقف الطلب بعد ٣ محاولات. اضغط الزر لإعادة الطلب؛ الإرسال لا يزال متوقفًا.';
    else if(command?.result==='linked')$('connection-notice').textContent='تم ربط الرقم. فعّل الإرسال من إعدادات الإرسال عندما تكون جاهزًا.';
    else if(command?.result==='disconnected')$('connection-notice').textContent='تم فصل الرقم. اضغط توليد QR جديد لإعادة الربط.';
    $('disconnect').disabled=connectionBusy||!connection.enabled&&!connection.session_ready&&!pending;
    $('generate-qr').disabled=connectionBusy;
    $('generate-qr').textContent=pending&&command.kind==='link'?'متابعة الربط وإظهار QR':'توليد QR جديد';
    $('auto').disabled=$('manual').disabled=!connection.enabled||!connection.session_ready||Boolean(pending);
   }
   if(d.qr&&/^data:image\/png;base64,/.test(d.qr)){$('qr').src=d.qr;$('qr').hidden=false;}else{$('qr').hidden=true;$('qr').removeAttribute('src');}
   const pairing=pending&&command.kind==='link';
   $('pairing-placeholder').hidden=!$('qr').hidden;
   $('pairing-placeholder').classList.toggle('is-loading',Boolean(pairing));
   $('pairing-title').textContent=pairing?'جارٍ تجهيز رمز الربط…':connection?.session_ready&&connection.enabled?'جلسة الرقم محفوظة':connection&&!connection.enabled?'الرقم مفصول':'اربط رقمك بواتساب';
   $('pairing-help').textContent=pairing?'ستظهر الصورة هنا تلقائيًا. يمكنك متابعة الربط بنفس الزر دون بدء طلب جديد.':connection?.description|| (connection?.session_ready&&connection.enabled?'عامل الإرسال يتصل وقت الحاجة ثم يغلق الاتصال، وتظل الجلسة محفوظة. لا تحتاج QR جديدًا.':'اضغط توليد QR جديد، ثم امسحه من الأجهزة المرتبطة في تطبيق واتساب.');
   showQrExpiry();
   $('sync').textContent='الجروبات المتزامنة: '+d.directory.length+(d.sync?.pending?' · جاري طلب تحديث الأسماء':'')+(d.sync?.last_completed?' · آخر تحديث: '+new Date(d.sync.last_completed).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'');
   const directoryKey=JSON.stringify(d.directory);if(directoryKey!==lastDirectoryKey){lastDirectoryKey=directoryKey;$('directory').replaceChildren();for(const w of d.directory)$('directory').append(element('p','',w.subject));}$('import').disabled=!d.directory.length;
   if(!settingsDirty){$('auto').checked=d.settings.auto_enabled;$('manual').checked=d.settings.manual_enabled;$('min').value=d.settings.gap_min;$('max').value=d.settings.gap_max;$('limit').value=d.settings.daily_limit;}
   if(!savingGroups&&!$('groups').contains(document.activeElement))renderGroups();
  }catch{notice('تعذر تحديث البيانات. تحقق من الاتصال ثم أعد المحاولة.',{quiet:true});}
 }
 $('settings-view').addEventListener('input',()=>{settingsDirty=true;$('save').textContent='حفظ التعديلات';});
 async function connectionAction(action){
  if(connectionBusy)return;connectionBusy=true;$('disconnect').disabled=$('generate-qr').disabled=true;
  try{
   await post({action});BrokerUI.notify(action==='qr'?'تم طلب الربط؛ انتظر ظهور QR.':'تم طلب فصل الرقم؛ بانتظار تأكيد العامل.',{kind:'info'});settingsDirty=false;$('auto').checked=$('manual').checked=false;
   $('connection-notice').textContent=action==='qr'?'تم طلب QR جديد وإيقاف الإرسال. انتظر ظهور الرمز هنا.':'تم طلب فصل الرقم وإيقاف الإرسال. بانتظار تأكيد العامل.';
   await load();
  }catch{BrokerUI.message($('connection-notice'),'تعذر حفظ الطلب. تحقق من الاتصال ثم أعد المحاولة.');}
  finally{
   connectionBusy=false;const c=data?.connection,cmd=c?.control,pending=cmd&&!cmd.done_at;
   $('disconnect').disabled=Boolean(c&&!c.enabled&&!c.session_ready&&!pending);
   $('generate-qr').disabled=false;
  }
 }
 $('disconnect').onclick=()=>connectionAction('disconnect');
 $('generate-qr').onclick=()=>connectionAction('qr');
 $('select-all').addEventListener('change',()=>{
  const selected=$('select-all').checked,groups=eligible();
  for(const g of groups)drafts.set(g.id,{...effective(g),enabled:selected,permitted:selected,paused:!selected});
  notice(selected?'تم تحديد كل الجروبات المربوطة في كل الصفحات. الغِ التفعيل للمستثناة ثم اضغط حفظ التحديد.':'تم إلغاء تحديد الجروبات. اضغط حفظ التحديد لتطبيق الإيقاف.');
  renderGroups();
 });
 $('discard-groups').onclick=()=>{drafts.clear();renderGroups();notice('تم إلغاء التعديلات غير المحفوظة.');};
 $('save-groups').onclick=async()=>{
  if(savingGroups||!drafts.size)return;
  const groups=[...drafts].map(([groupId,value])=>({groupId,...value}));
  if(groups.some(d=>data.groups.find(g=>g.id===d.groupId)?.jid!==(d.jid||null))){notice('احفظ تغيير ربط الجروب من زر حفظ الجروب أولًا، ثم احفظ التحديد.');return;}
  savingGroups=true;renderGroups();
  try{
   await post({action:'groups',groups});drafts.clear();
   notice('تم حفظ التحديد لـ '+groups.length+' جروب. الإرسال يخضع للموعد والفاصل والحد اليومي.');
   await load();
  }catch{notice('لم يتم حفظ التحديد؛ قد يكون ربط جروب تغير أو أصبح غير متاح. راجع التعديلات وأعد المحاولة.');}
  finally{savingGroups=false;renderGroups();}
 };
 $('search').addEventListener('input',()=>{page=1;renderGroups();});$('filter').addEventListener('change',()=>{page=1;renderGroups();});
 $('prev').onclick=()=>{page--;renderGroups();};$('next').onclick=()=>{page++;renderGroups();};
 $('save').onclick=async()=>{const bad=['min','max','limit'].map(id=>$(id)).find(input=>!input.value||!input.checkValidity());if(bad){BrokerUI.invalid(bad,'راجع القيمة المحددة؛ يجب أن تكون رقمًا صحيحًا داخل الحدود المسموحة.');return;}if(Number($('max').value)<Number($('min').value)){BrokerUI.invalid($('max'),'أكبر فاصل لازم يكون مساويًا لأقل فاصل أو أكبر منه.');return;}const button=$('save');button.disabled=true;try{await post({action:'settings',auto:$('auto').checked,manual:$('manual').checked,min:Number($('min').value),max:Number($('max').value),limit:Number($('limit').value)});settingsDirty=false;button.textContent='حفظ إعدادات الإرسال';notice('تم حفظ إعدادات الإرسال');await load();}catch{notice('تعذر حفظ الإعدادات؛ راجع الفاصل والحد اليومي.');}finally{button.disabled=false;}};
 $('refresh').onclick=async()=>{try{await post({action:'refresh'});notice('تم طلب مزامنة أسماء الجروبات.');await load();}catch{notice('تعذر طلب المزامنة');}};
 $('import').onclick=async()=>{const button=$('import');button.disabled=true;try{const result=await post({action:'import-groups'});notice('تم استيراد '+result.imported+' جروب. الجروبات الجديدة موقوفة بدون تصريح إرسال.');await load();}catch{notice('تعذر استيراد الجروبات');}finally{button.disabled=false;}};
 function showQrExpiry(){
  const expires=data?.qr_expires_at?new Date(data.qr_expires_at).getTime():0;
  if(expires&&expires<=Date.now()){$('qr').hidden=true;$('qr').removeAttribute('src');$('pairing-placeholder').hidden=false;}
  $('qr-expiry').textContent=!$('qr').hidden&&expires?'رمز صالح لمدة '+Math.max(0,Math.ceil((expires-Date.now())/1000))+' ثانية · يتجدد تلقائيًا':'';
 }
 setInterval(()=>{if(BrokerUI.active(['whatsapp']))showQrExpiry();},1000);
 BrokerUI.poll(load,{views:['overview','groups','whatsapp'],interval:()=>BrokerUI.active(['whatsapp'])&&data?.connection?.control&&!data.connection.control.done_at?2000:30000});
})();
