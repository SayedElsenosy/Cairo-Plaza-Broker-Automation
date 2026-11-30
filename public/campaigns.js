(()=>{
 const $=id=>document.getElementById(id),api='/api/campaigns';
 let authorized=false,today='',current=null,pdf=null,busy=false,lastPreview=null;
 const labels={draft:'مسودة',scheduled:'في الطابور',activated:'دخلت التنفيذ',needs_review:'تحتاج مراجعة',cancelled:'ملغاة'};
 const errors={save_unavailable:'تعذر حفظ الحملة الآن؛ المعاينة السابقة محفوظة ويمكن إعادة المحاولة.',invalid_campaign:'اكتب اسم الحملة واختر تاريخ اليوم أو تاريخًا لاحقًا.',campaign_locked:'الحملة محفوظة في الطابور أو بدأت التنفيذ؛ لا يمكن تغيير محتواها الآن.',draft_changed:'اتغيرت الحملة من مكان آخر. افتحها من القائمة لتحميل أحدث نسخة.',generate_first_or_changed:'ولّد محتوى الحملة أولًا، أو أعد فتح أحدث نسخة منها.',no_eligible_unit:'لا توجد وحدة جديدة مستوفية شروط الإتاحة وعدم التكرار.',campaign_missing:'الحملة غير موجودة.',source_or_generation_unavailable:'تعذر الوصول لمصدر العروض أو توليد الرسالة. المعاينة السابقة محفوظة؛ أعد المحاولة.',campaign_stale:'بيانات الوحدة اتغيرت وتحتاج معاينة جديدة.'};
 const say=text=>$('status').textContent=text;
 const editable=()=>authorized&&(!current||['draft','needs_review'].includes(current.status));
 const meta=()=>({name:$('campaign-name').value.trim(),startDate:$('campaign-start').value});
 function controls(){
  $('new-campaign').disabled=!authorized||busy;$('refresh').disabled=busy||!editable();$('prepare').disabled=busy||!editable()||!current?.post||current.status!=='draft';
  $('copy').disabled=busy||!current?.post;$('download').disabled=busy||!pdf;
  $('campaign-name').disabled=busy||!editable();$('campaign-start').disabled=busy||!editable();$('close-campaign').disabled=busy;
  $('cancel-campaign').hidden=!current||!['draft','scheduled','needs_review'].includes(current.status);$('cancel-campaign').disabled=busy;
 }
 async function post(action,body={}){const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...body}),cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.status||'source_or_generation_unavailable');return d;}
 function show(item){current=item;pdf=null;lastPreview=item?.unit_code?{code:item.unit_code,floor:item.floor}:null;$('campaign-editor').hidden=false;$('campaign-name').value=item?.name||'حملة جديدة';$('campaign-start').value=item?.start_date||today;$('campaign-start').min=today;$('campaign-editor-title').textContent=item?item.name+' · '+labels[item.status]:'حملة جديدة';$('post').textContent=item?.post||'لم يتم توليد المحتوى بعد.';say(item?.issue==='unit_or_terms_changed'?'الوحدة أو شروطها تغيرت؛ عدّل التاريخ وولّد معاينة جديدة ثم احفظ.':item?.issue==='source_unavailable'?'تعذر تجهيز الحملة من المصدر؛ ستُعاد المحاولة تلقائيًا.':item?.status==='scheduled'?'الحملة محفوظة وستأخذ دورها بدءًا من '+item.start_date+'.':item?.status==='activated'?'الحملة دخلت التنفيذ. حالة كل جروب في قسم الجروبات.':'ابدأ بتوليد محتوى الحملة ثم احفظها.');controls();}
 async function load(){
  try{const r=await fetch(api,{cache:'no-store'});if(r.status===401){authorized=false;controls();return;}if(!r.ok)throw Error();const d=await r.json();authorized=true;today=d.today;$('queue-list').replaceChildren();
   for(const item of d.campaigns){const row=document.createElement('div');row.className='line';const text=document.createElement('span');text.textContent=item.name+' · بدءًا من '+item.start_date+' · '+labels[item.status]+(item.activated_date?' · التنفيذ '+item.activated_date:'')+(item.unit_code?' · '+item.unit_code:'');const open=document.createElement('button');open.className='secondary';open.textContent='فتح الحملة';open.onclick=async()=>{if(busy)return;busy=true;controls();try{show((await post('open',{id:item.id})).item);}catch(e){say(errors[e.message]||'تعذر فتح الحملة.');}finally{busy=false;controls();}};row.append(text,open);$('queue-list').append(row);}
   if(!d.campaigns.length)$('queue-list').textContent='لا توجد حملات بعد. اضغط إنشاء حملة.';
   controls();
  }catch{if(!$('campaign-editor').hidden)say('تعذر تحديث قائمة الحملات؛ محتوى الحملة الحالي محفوظ.');}
 }
 $('new-campaign').onclick=()=>{if(!busy)show(null);};$('close-campaign').onclick=()=>{$('campaign-editor').hidden=true;};
 $('refresh').onclick=async()=>{
  if(busy||!editable())return;busy=true;controls();say('جاري اختيار وحدة عشوائية وتوليد الرسالة والأوفر...');
  try{
   if(!current){const d=await post('create',meta());current=d.item;}
   const d=await post('generate',{id:current.id,version:current.version,...meta(),...(lastPreview?{avoid:lastPreview}:{})});
   current=d.item;pdf=d.pdf;lastPreview={code:current.unit_code,floor:current.floor};$('post').textContent=current.post;$('campaign-editor-title').textContent=current.name+' · مسودة';say('تم توليد معاينة بتاريخ '+current.generated_on+' للوحدة '+current.unit_code+'. راجعها ثم احفظ الحملة.');await load();
  }catch(e){say(errors[e.message]||'تعذر التوليد. المعاينة السابقة لم تتغير.');}finally{busy=false;controls();}
 };
 $('prepare').onclick=async()=>{
  if(busy||!current?.post||!editable())return;busy=true;controls();say('جاري حفظ الحملة في الطابور...');
  try{const d=await post('save',{id:current.id,version:current.version,...meta()});current=d.item;$('campaign-editor-title').textContent=current.name+' · في الطابور';say('تم حفظ الحملة. ستأخذ دورها بدءًا من '+current.start_date+' على موعد البداية العام.');await load();}catch(e){say(errors[e.message]||'تعذر الحفظ. الرسالة والأوفر ما زالا ظاهرين؛ أعد المحاولة.');}finally{busy=false;controls();}
 };
 $('cancel-campaign').onclick=async()=>{if(busy||!current)return;busy=true;controls();try{await post('cancel',{id:current.id,version:current.version});current.status='cancelled';say('تم إلغاء الجدولة قبل التنفيذ.');await load();}catch(e){say(errors[e.message]||'تعذر إلغاء الجدولة.');}finally{busy=false;controls();}};
 $('copy').onclick=async()=>{try{const {formatWhatsAppPost}=await import('/whatsapp-format.js');await navigator.clipboard.writeText(formatWhatsAppPost(current.post));say('تم نسخ الرسالة بتنسيق أرقام مناسب لواتساب.');}catch{say('تعذر نسخ الرسالة بتنسيق واتساب؛ أعد المحاولة.');}};
 $('download').onclick=()=>{if(!pdf)return;const bytes=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),link=document.createElement('a');link.href=url;link.download='Cairo-Plaza-preview.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 load();setInterval(()=>{if(!busy)load();},30000);
})();
