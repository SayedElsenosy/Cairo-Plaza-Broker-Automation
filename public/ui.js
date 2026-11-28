(()=>{
const $=id=>document.getElementById(id),titles={overview:'لوحة التحكم',campaign:'الحملة اليومية',whatsapp:'ربط الواتساب',groups:'الجروبات',history:'الحملات السابقة',settings:'الإعدادات'};
const links=[...document.querySelectorAll('#nav a')],tabs=[...document.querySelectorAll('#subtabs button')];let cur='';
function pill(){const a=document.querySelector('#nav a.on'),p=$('pill');if(!a||!p)return;p.style.width=a.offsetWidth+'px';p.style.height=a.offsetHeight+'px';p.style.transform='translate('+a.offsetLeft+'px,'+a.offsetTop+'px)';}
function tab(value){for(const b of tabs){const active=b.dataset.tab===value;b.classList.toggle('on',active);b.setAttribute('aria-selected',String(active));}for(const panel of document.querySelectorAll('#sender-panel > div[data-tab]')){const active=panel.dataset.tab===value;panel.classList.toggle('off',!active);panel.hidden=!active;}}
function refreshEmpty(){const any=[...document.querySelectorAll('#view > [data-view]')].some(e=>!e.classList.contains('off')&&!e.hidden&&e.id!=='notice');$('empty').hidden=any;}
function show(value){let v=value==='sender-panel'?'whatsapp':value==='system'?'overview':value;if(!titles[v])v='overview';cur=v;$('title').textContent=titles[v];for(const a of links){const active=a.dataset.go===v;a.classList.toggle('on',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}let i=0;for(const e of document.querySelectorAll('#view > [data-view]')){const active=e.dataset.view.split(' ').includes(v);e.classList.toggle('off',!active);if(active){e.style.setProperty('--i',i++);e.classList.remove('in');void e.offsetWidth;e.classList.add('in');}}if(v==='groups')tab('groups');else if(v==='whatsapp')tab('link');refreshEmpty();pill();}
for(const a of links)a.setAttribute('aria-label',titles[a.dataset.go]);
window.addEventListener('hashchange',()=>show(location.hash.slice(1)));
for(const b of tabs){b.onclick=()=>tab(b.dataset.tab);b.addEventListener('keydown',e=>{const i=tabs.indexOf(b);let n;if(e.key==='ArrowLeft')n=(i+1)%tabs.length;else if(e.key==='ArrowRight')n=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=tabs.length-1;else return;e.preventDefault();tabs[n].click();tabs[n].focus();});}
// Keep authoritative counts intact; never animate by mutating the observed count.
const ss=$('sender-state');function mirror(){const t=ss.textContent.trim(),connected=t.startsWith('واتساب متصل');$('wa-card').textContent=connected?'متصل':t.includes('غير متصل')?'غير متصل':t.includes('متوقفة')?'الخدمة متوقفة':'جاري التحقق';document.querySelector('.ring i')?.classList.toggle('is-connected',connected);}
new MutationObserver(mirror).observe(ss,{childList:true,characterData:true,subtree:true});mirror();
const mo=new MutationObserver(refreshEmpty);for(const e of document.querySelectorAll('#view > [data-view]'))mo.observe(e,{attributes:true,attributeFilter:['hidden']});
const qr=$('sender-qr');function qrBox(){qr.parentElement.classList.toggle('has',!qr.hidden);}new MutationObserver(qrBox).observe(qr,{attributes:true,attributeFilter:['hidden']});qrBox();
window.addEventListener('resize',pill);document.fonts?.ready.then(pill);show(location.hash.slice(1));
})();
