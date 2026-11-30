import test from 'node:test';import assert from 'node:assert/strict';
import {messageFacts,renderMessage,fullMessage} from '../src/ai-message.mjs';import {fixture,demoUnits} from '../src/fixture.mjs';
const date='2026-11-28',catalog=messageFacts(fixture,date,demoUnits);
const template='🏢 كايرو بلازا — ابدأ من احتياجك\n\nاختيار عملي تعرضه بشكل واضح، ودي تفاصيله: '+catalog.required.map(id=>catalog.facts.find(f=>f.id===id).hint+' {{'+id+'}}').join(' · ')+'\n\nخلّي الخطوة الجاية اختيار النشاط والمساحة اللي يناسبك. ابعتلنا طلبك ونكمل معاك التفاصيل.';
test('AI writes the complete message and chooses the order; only verified facts are substituted',async()=>{
 const c=await fullMessage({message:async()=>template},fixture,date,demoUnits);assert.ok(c.post.startsWith('🏢 كايرو بلازا — ابدأ'));assert.match(c.post,/4,020,000/);assert.equal(c.messageEngine,'cloudflare_ai');assert.ok(!c.post.includes('اختيارات المساحات والأسعار حسب النشاط'));assert.ok(!c.post.includes('فرصة تعرضها على عميلك'));
 const reversed=template.replace(catalog.required.map(id=>catalog.facts.find(f=>f.id===id).hint+' {{'+id+'}}').join(' · '),[...catalog.required].reverse().map(id=>catalog.facts.find(f=>f.id===id).hint+' {{'+id+'}}').join(' · '));assert.notEqual(renderMessage(reversed,catalog),c.post);
 assert.equal((await fullMessage({message:()=>{throw Error('must preserve reviewed draft')}},fixture,date,demoUnits,c.messageDraft)).post,c.post);
 await assert.rejects(()=>fullMessage({message:async()=>template},{...fixture,area:61},date,[{...fixture,area:61},...demoUnits.slice(1)],c.messageDraft));
});
test('missing/duplicate/unknown claims, extra numbers, maintenance, misleading promises and old footer never pass',()=>{
 for(const bad of [template.replace('{{U0}}',''),template+'{{U0}}',template+'{{U99}}',template+' سعر خاص 100 جنيه',template+' وديعة الصيانة',template+' عائد مضمون',template+' تفاصيل جدول السداد حسب الأوفر المرفق.'])assert.throws(()=>renderMessage(bad,catalog));
});
test('provider failure does not silently fall back to the old catalog template',async()=>{
 await assert.rejects(()=>fullMessage({message:async()=>{throw Error('unavailable')}},fixture,date,demoUnits));
});

test('total and deposit values cannot be swapped under misleading labels',()=>{const total=catalog.facts.find(f=>f.hint==='إجمالي سعر الوحدة').id,down=catalog.facts.find(f=>f.hint==='المقدم أو دفعة البداية').id;const swapped=template.replace('{{'+total+'}}','{{SWAP}}').replace('{{'+down+'}}','{{'+total+'}}').replace('{{SWAP}}','{{'+down+'}}');assert.throws(()=>renderMessage(swapped,catalog));});

test('invalid full copy is repaired with validation feedback, never rendered as a stale template',async()=>{
 let calls=0;const c=await fullMessage({message:async(d,f,correction)=>{calls++;if(calls===1)return template+' في التجمع';assert.ok(correction.feedback);return template;}},fixture,date,demoUnits);assert.equal(calls,2);assert.ok(!c.post.includes('التجمع'));
});

test('messages addressing brokers instead of the buyer are rejected',()=>{
 for(const phrase of ['لو عميلك بيدور','اعرضها على عملائك','فرصة لعملاء حضرتك','رسالة لشركائنا من البروكر'])assert.throws(()=>renderMessage(template+phrase,catalog));
});

test('repeating a unit type immediately beside its fact slot is rejected',()=>assert.throws(()=>renderMessage(template.replace('{{U0}}','عيادتك {{U0}}'),catalog)));

test('the project name may repeat naturally without allowing duplicate financial claims',()=>{assert.ok(renderMessage(template+' {{U2}}',catalog).includes('كايرو بلازا'));const total=catalog.facts.find(f=>f.hint==='إجمالي سعر الوحدة').id;assert.throws(()=>renderMessage(template+' {{'+total+'}}',catalog));});


test('natural floor and a shared deposit label preserve verified values without weakening other labels',()=>{
 const u={...fixture,plan:{...fixture.plan,months:60,downPaymentPct:'5',installmentIntervalMonths:3}},facts=messageFacts(u,date,[u]);
 const down=facts.facts.find(f=>f.hint==='المقدم أو دفعة البداية').id,pct=facts.facts.find(f=>f.hint.startsWith('نسبة المقدم')).id;
 const base=facts.facts.filter(f=>![down,pct].includes(f.id)).map(f=>f.id==='U1'?'في {{U1}}':f.hint+' {{'+f.id+'}}').join(' · ');
 const draft='مساحة تناسب نشاطك في كايرو بلازا، دي التفاصيل اللي تساعدك تختار. '+base+' · مقدم {{'+down+'}} بنسبة {{'+pct+'}}. ابعتلنا لو تحب تعرف تفاصيل الوحدة.';
 assert.ok(renderMessage(draft,facts).includes('5%'));
 assert.ok(renderMessage(draft.replace('مقدم {{'+down+'}} بنسبة {{'+pct+'}}','مقدم {{'+pct+'}} بقيمة {{'+down+'}}'),facts).includes('5%'));
 assert.throws(()=>renderMessage(draft.replace('بنسبة {{'+pct+'}}','إجمالي السعر {{'+pct+'}}'),facts));
 assert.throws(()=>renderMessage(draft.replace('مقدم {{'+down+'}}','إجمالي السعر {{'+down+'}}'),facts));
});
