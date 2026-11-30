(()=>{
 const $=id=>document.getElementById(id),api='/api/campaigns';
 let authorized=false,today='',current=null,pdf=null,busy=false,lastPreview=null,loading=false,listKey='',items=[],localRevision=0;
 const labels={draft:'مسودة',scheduled:'في الطابور',activated:'دخلت التنفيذ',needs_review:'تحتاج مراجعة',cancelled:'ملغاة'};
 const errors={source_capacity_exceeded:'خدمة الأوفرات وصلت لحد موارد التشغيل. المعاينة السابقة محفوظة؛ لم يتم حفظ محتوى جديد.',inventory_source_unavailable:'تعذرت قراءة المخزون الحي؛ المعاينة السابقة محفوظة.',pdf_source_unavailable:'تعذر التحقق من بيانات الأوفر؛ المعاينة السابقة محفوظة.',ai_generation_unavailable:'خدمة صياغة الرسائل غير متاحة الآن؛ المعاينة السابقة محفوظة.',save_unavailable:'تعذر حفظ الحملة الآن؛ المعاينة السابقة محفوظة ويمكن إعادة المحاولة.',invalid_campaign:'اكتب اسم الحملة واختر تاريخ اليوم أو تاريخًا لاحقًا.',campaign_locked:'الحملة محفوظة في الطابور أو بدأت التنفيذ؛ لا يمكن تغيير محتواها الآن.',draft_changed:'اتغيرت الحملة من مكان آخر. افتحها من القائمة لتحميل أحدث نسخة.',generate_first_or_changed:'ولّد محتوى الحملة أولًا، أو أعد فتح أحدث نسخة منها.',no_eligible_unit:'لا توجد وحدة جديدة مستوفية شروط الإتاحة وعدم التكرار.',campaign_missing:'الحملة غير موجودة.',source_or_generation_unavailable:'تعذر الوصول لمصدر العروض أو توليد الرسالة. المعاينة السابقة محفوظة؛ أعد المحاولة.',campaign_stale:'بيانات الوحدة اتغيرت وتحتاج معاينة جديدة.'};
 const say=(text,options)=>BrokerUI.message($('status'),text,options);
 const editable=()=>authorized&&(!current||['draft','needs_review'].includes(current.status));
 const meta=()=>({name:$('campaign-name').value.trim(),startDate:$('campaign-start').value});
 function validateMeta(){
  if(!meta().name){BrokerUI.invalid($('campaign-name'),'اكتب اسم الحملة أولًا.');return false;}
  if(!meta().startDate||meta().startDate<today){BrokerUI.invalid($('campaign-start'),'اختر تاريخ اليوم أو تاريخًا لاحقًا.');return false;}
  return true;
 }
 function controls(){
  $('new-campaign').disabled=!authorized||busy;$('refresh').disabled=busy||!editable();$('prepare').disabled=busy||!editable()||!current?.post||current.status!=='draft';
  $('copy').disabled=busy||!current?.post;$('download').disabled=busy||!pdf;
  $('campaign-name').disabled=busy||!editable();$('campaign-start').disabled=busy||!editable();$('close-campaign').disabled=busy;
  $('cancel-campaign').hidden=!current||!['draft','scheduled','needs_review'].includes(current.status);$('cancel-campaign').disabled=busy;
 }
 async function post(action,body={}){const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...body}),cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.status||'source_or_generation_unavailable');return d;}
 function show(item){current=item;pdf=null;lastPreview=item?.unit_code?{code:item.unit_code,floor:item.floor}:null;$('campaign-editor').hidden=false;$('campaign-name').value=item?.name||'حملة جديدة';$('campaign-start').value=item?.start_date||today;$('campaign-start').min=today;$('campaign-editor-title').textContent=item?item.name+' · '+labels[item.status]:'حملة جديدة';$('post').textContent=item?.post||'لم يتم توليد المحتوى بعد.';say(item?.issue==='unit_or_terms_changed'?'الوحدة أو شروطها تغيرت؛ عدّل التاريخ وولّد معاينة جديدة ثم احفظ.':item?.issue==='source_unavailable'?'تعذر تجهيز الحملة من المصدر؛ ستُعاد المحاولة تلقائيًا.':item?.status==='scheduled'?'الحملة محفوظة وستأخذ دورها بدءًا من '+item.start_date+'.':item?.status==='activated'?'الحملة دخلت التنفيذ. حالة كل جروب في قسم الجروبات.':'ابدأ بتوليد محتوى الحملة ثم احفظها.');controls();}
 function renderList(){
  const key=JSON.stringify(items.map(i=>[i.id,i.name,i.start_date,i.status,i.activated_date,i.unit_code,i.version]));if(key===listKey)return;listKey=key;$('queue-list').replaceChildren();
  for(const item of items){const row=document.createElement('div');row.className='line';const text=document.createElement('span');text.textContent=item.name+' · بدءًا من '+item.start_date+' · '+labels[item.status]+(item.activated_date?' · التنفيذ '+item.activated_date:'')+(item.unit_code?' · '+item.unit_code:'');const open=document.createElement('button');open.className='secondary';open.textContent='فتح الحملة';open.onclick=async()=>{if(busy)return;busy=true;controls();try{show((await post('open',{id:item.id})).item);}catch(e){say(errors[e.message]||'تعذر فتح الحملة.',{kind:'error'});}finally{busy=false;controls();}};row.append(text,open);$('queue-list').append(row);}
  if(!items.length)$('queue-list').textContent='لا توجد حملات بعد. اضغط إنشاء حملة.';
 }
 function remember(item){
  localRevision++;const i=items.findIndex(x=>x.id===item.id);if(i<0)items.push(item);else items[i]=item;
  const order={scheduled:0,draft:1,needs_review:2};items.sort((a,b)=>(order[a.status]??3)-(order[b.status]??3)||a.start_date.localeCompare(b.start_date)||(BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0));items=items.slice(0,100);renderList();
 }
 async function load(){
  if(loading||busy)return;loading=true;const readRevision=localRevision;if(!authorized)$('queue-status').textContent='جاري تحميل الحملات…';
  try{const r=await fetch(api,{cache:'no-store'});if(r.status===401){authorized=false;controls();$('queue-status').textContent='سجل الدخول لعرض الحملات.';return;}if(!r.ok)throw Error();const d=await r.json();authorized=true;today=d.today;if(readRevision===localRevision){items=d.campaigns;renderList();}$('queue-status').textContent='';controls();}
  catch{BrokerUI.message($('queue-status'),'تعذر تحديث قائمة الحملات؛ البيانات الحالية محفوظة.',{quiet:true});}
  finally{loading=false;}
 }
 $('new-campaign').onclick=()=>{if(!busy){show(null);$('campaign-name').focus();}};$('close-campaign').onclick=()=>{$('campaign-editor').hidden=true;};
 $('refresh').onclick=async()=>{
  if(busy||!editable()||!validateMeta())return;busy=true;controls();say('جاري اختيار وحدة عشوائية وتوليد الرسالة والأوفر...');
  try{
   if(!current){const d=await post('create',meta());current=d.item;remember(current);}
   const d=await post('generate',{id:current.id,version:current.version,...meta(),...(lastPreview?{avoid:lastPreview}:{})});
   current=d.item;pdf=d.pdf;lastPreview={code:current.unit_code,floor:current.floor};$('post').textContent=current.post;$('campaign-editor-title').textContent=current.name+' · مسودة';remember(current);say('تم توليد معاينة بتاريخ '+current.generated_on+' للوحدة '+current.unit_code+'. راجعها ثم احفظ الحملة.');
  }catch(e){say(errors[e.message]||'تعذر التوليد. المعاينة السابقة لم تتغير.',{kind:'error'});}finally{busy=false;controls();}
 };
 $('prepare').onclick=async()=>{
  if(busy||!current?.post||!editable()||!validateMeta())return;busy=true;controls();say('جاري حفظ الحملة في الطابور...');
  try{const d=await post('save',{id:current.id,version:current.version,...meta()});current=d.item;$('campaign-editor-title').textContent=current.name+' · في الطابور';remember(current);say('تم حفظ الحملة. ستأخذ دورها بدءًا من '+current.start_date+' على موعد البداية العام.');}catch(e){say(errors[e.message]||'تعذر الحفظ. الرسالة والأوفر ما زالا ظاهرين؛ أعد المحاولة.',{kind:'error'});}finally{busy=false;controls();}
 };
 $('cancel-campaign').onclick=async()=>{if(busy||!current)return;busy=true;controls();try{await post('cancel',{id:current.id,version:current.version});current.status='cancelled';current.version++;remember(current);say('تم إلغاء الجدولة قبل التنفيذ.');}catch(e){say(errors[e.message]||'تعذر إلغاء الجدولة.',{kind:'error'});}finally{busy=false;controls();}};
 $('copy').onclick=async()=>{try{const {formatWhatsAppPost}=await import('/whatsapp-format.js');await navigator.clipboard.writeText(formatWhatsAppPost(current.post));say('تم نسخ الرسالة بتنسيق أرقام مناسب لواتساب.');}catch{say('تعذر نسخ الرسالة بتنسيق واتساب؛ أعد المحاولة.');}};
 $('download').onclick=()=>{if(!pdf)return;const bytes=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),link=document.createElement('a');link.href=url;link.download='Cairo-Plaza-preview.pdf';link.click();say('تم تجهيز معاينة PDF للتحميل.',{kind:'info'});setTimeout(()=>URL.revokeObjectURL(url),1000);};
 BrokerUI.poll(load,{views:['campaign'],interval:30000});
})();
