import test from 'node:test';
import assert from 'node:assert/strict';
import {composeAutomaticCaption,deliveryCaption} from '../src/broker-caption.mjs';
import {formatWhatsAppPost} from '../src/whatsapp-format.mjs';

test('sales caption leads with the offer type, uses verified facts and directs to the PDF',()=>{
 const s={project:'kawn',type:'Clinic',floor:'05-5th',code:'A-CL-5th-26',area:37.29,
  totalPrice:'4739695.00',plan:{downPayment:'473969.50',months:108}};
 const frozen=JSON.stringify(s);
 const caption=composeAutomaticCaption(s);
 assert.match(caption,/بتدور لعميلك على عيادة/);assert.match(caption,/الدور الخامس/);
 assert.match(caption,/37\.29/);assert.match(caption,/473,969\.50/);
 assert.match(caption,/9\u2069 سنين/);assert.match(caption,/افتح الأوفر المرفق/);
 assert.doesNotMatch(caption,/A-CL|4,739,695|`|خصم|أفضل/);assert.ok(caption.length<1024);
 assert.equal(JSON.stringify(s),frozen);
});
test('Cairo minor units use the exact deposit and omit unverified plan length and floor',()=>{
 const c=composeAutomaticCaption({project:'cairo-plaza',type:'shop',floor:'unknown',area:51,plan:{payments:[{kind:'down_payment',amountMinor:12345678}]}});
 assert.match(c,/123,456\.78/);assert.doesNotMatch(c,/سنين|شهر|unknown/);assert.match(c,/محل/);
});
test('does not invent facts or affect existing manual transport formatting',()=>{
 assert.equal(composeAutomaticCaption({project:'other',area:'garbage'}),null);
 const post='مقدم 123,456.78 جنيه';
 assert.equal(deliveryCaption({post}),formatWhatsAppPost(post));
 const c=composeAutomaticCaption({projectName:'*Kawn*',area:40,plan:{downPayment:'invalid',months:0}});
 assert.match(c,/في \*Kawn\*/);assert.doesNotMatch(c,/مقدم|شهر|سنين/);
});
