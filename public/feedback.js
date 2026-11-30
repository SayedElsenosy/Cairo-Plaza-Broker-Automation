(()=>{
 const wrapped=new WeakMap(),timers=new WeakMap();let actions=0;
 const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
 const toasts=node('div','ui-toasts');toasts.id='ui-toasts';toasts.setAttribute('aria-label','إشعارات العمليات');document.body.append(toasts);
 const progress=node('div','ui-progress');progress.id='ui-progress';progress.hidden=true;progress.setAttribute('role','progressbar');progress.setAttribute('aria-label','جارٍ تنفيذ العملية');document.body.append(progress);
 function dismiss(toast){clearTimeout(timers.get(toast));toast.remove();}
 function notify(text,{kind='success',key}={}){
  if(!text)return;
  const existing=[...toasts.children].find(t=>key?t.dataset.key===key:t.dataset.message===text);
  if(existing&&existing.dataset.message===text&&existing.dataset.kind===kind){clearTimeout(timers.get(existing));timers.set(existing,setTimeout(()=>dismiss(existing),kind==='error'?9000:5000));return;}
  if(existing)dismiss(existing);
  while(toasts.children.length>=3)dismiss(toasts.firstElementChild);
  const toast=node('div','ui-toast');toast.dataset.kind=kind;toast.dataset.message=text;if(key)toast.dataset.key=key;
  toast.setAttribute('role',kind==='error'?'alert':'status');toast.setAttribute('aria-atomic','true');
  const message=node('div','ui-toast-message',({success:'✓ ',error:'! ',warning:'! ',info:'• '}[kind]||'• ')+text);
  const close=node('button','ui-toast-close','×');close.type='button';close.setAttribute('aria-label','إغلاق الإشعار');close.onclick=()=>dismiss(toast);
  toast.append(message,close);toasts.append(toast);
  const arm=()=>{clearTimeout(timers.get(toast));timers.set(toast,setTimeout(()=>dismiss(toast),kind==='error'?9000:5000));};
  toast.addEventListener('mouseenter',()=>clearTimeout(timers.get(toast)));toast.addEventListener('mouseleave',arm);
  toast.addEventListener('focusin',()=>clearTimeout(timers.get(toast)));toast.addEventListener('focusout',arm);arm();
 }
 function announce(text,{key}={}){
  if(/^تم (طلب|تسجيل طلب|تحديد|إلغاء تحديد|إلغاء التعديلات)/.test(text))notify(text,{kind:'info',key});
  else if(/^تم /.test(text))notify(text,{key});
  else if(/^(تعذر|لم يتم حفظ|اتغيرت)/.test(text))notify(text,{kind:'error',key});
  else if(/^(اكتب|اختر|ولّد|لا توجد وحدة)/.test(text))notify(text,{kind:'warning',key});
 }
 function message(target,text,{quiet=false,kind}={}){if(target){target.textContent=text;if(!quiet){if(kind)notify(text,{kind,key:target.id});else announce(text,{key:target.id});}}}
 function begin(button){
  actions++;progress.hidden=false;button.dataset.uiBusy='true';button.setAttribute('aria-busy','true');
  const old=button.getAttribute('aria-disabled');button.setAttribute('aria-disabled','true');
  return ()=>{delete button.dataset.uiBusy;button.removeAttribute('aria-busy');if(old===null)button.removeAttribute('aria-disabled');else button.setAttribute('aria-disabled',old);actions--;progress.hidden=actions===0;};
 }
 function enhance(root){
  const buttons=root.matches?.('button')?[root]:[...root.querySelectorAll?.('button')||[]];
  for(const button of buttons){
   const original=button.onclick;
   if(!original||original.constructor.name!=='AsyncFunction'||wrapped.get(button)===original)continue;
   const handler=async function(event){
    if(button.dataset.uiBusy==='true')return;
    const done=begin(button);
    try{return await original.call(this,event);}
    catch{notify('تعذر إتمام العملية. أعد المحاولة؛ لم يتم تأكيد الحفظ.',{kind:'error'});}
    finally{done();}
   };
   wrapped.set(button,handler);button.onclick=handler;
  }
 }
 document.addEventListener('click',event=>{const b=event.target.closest?.('button');if(b?.dataset.uiBusy==='true'){event.preventDefault();event.stopImmediatePropagation();}},true);
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toasts.lastElementChild)dismiss(toasts.lastElementChild);});
 document.addEventListener('input',event=>event.target.removeAttribute?.('aria-invalid'));
 document.addEventListener('DOMContentLoaded',()=>enhance(document));
 new MutationObserver(records=>{for(const record of records)for(const added of record.addedNodes)if(added.nodeType===1)enhance(added);}).observe(document.body,{childList:true,subtree:true});
 const view=()=>{const h=location.hash.slice(1);return !h||h==='system'?'overview':h==='sender-panel'?'whatsapp':h;};
 const active=views=>!document.hidden&&views.includes(view());
 function poll(callback,{views,interval=30000}){
  let timer,busy=false;
  const delay=()=>typeof interval==='function'?interval():interval;
  async function tick(){
   clearTimeout(timer);
   if(!active(views)||busy)return;
   busy=true;try{await callback();}finally{busy=false;if(active(views))timer=setTimeout(tick,delay());}
  }
  const wake=()=>{clearTimeout(timer);if(active(views))tick();};
  window.addEventListener('hashchange',wake);document.addEventListener('visibilitychange',wake);wake();
 }
 function invalid(control,text){control.setAttribute('aria-invalid','true');control.focus();notify(text,{kind:'warning'});}
 window.BrokerUI={notify,announce,message,poll,active,invalid};
})();
