(()=>{
const views=[...document.querySelectorAll('.view-panel')],links=[...document.querySelectorAll('nav [data-view]')];
function route(){let id=location.hash.slice(1);if(id==='groups'||id==='overview'||!views.some(v=>v.id===id))id='sender-panel';for(const v of views)v.classList.toggle('is-active',v.id===id);for(const a of links){if(a.dataset.view===id)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}}
window.addEventListener('hashchange',route);route();
for(const button of document.querySelectorAll('[data-sender-tab]'))button.addEventListener('click',()=>{for(const b of document.querySelectorAll('[data-sender-tab]')){const active=b===button;b.setAttribute('aria-selected',String(active));document.getElementById('sender-'+b.dataset.senderTab).hidden=!active;}});
const tabs=[...document.querySelectorAll('[data-sender-tab]')];for(const tab of tabs)tab.addEventListener('keydown',e=>{const i=tabs.indexOf(tab);let next;if(e.key==='ArrowLeft')next=(i+1)%tabs.length;else if(e.key==='ArrowRight')next=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;else return;e.preventDefault();tabs[next].click();tabs[next].focus();});
})();
