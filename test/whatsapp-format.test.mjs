import test from 'node:test';
import assert from 'node:assert/strict';
import {formatWhatsAppPost} from '../src/whatsapp-format.mjs';
const isolate=n=>'\u2066`'+n+'`\u2069';
test('isolates complete decimal amounts without changing digits, separators or campaign code',()=>{
 const raw='الوحدة A/5TH/OFF/04 مساحتها 157 م² وسعر المتر 72,500 جنيه وإجمالي السعر 11,382,500 جنيه. المقدم 142,281.25 جنيه، مع 79 قسط شهري بقيمة 142,281.25 جنيه على 80 شهرًا';
 const sent=formatWhatsAppPost(raw);
 assert.ok(sent.includes('A/5TH/OFF/04'));
 assert.equal(sent.split(isolate('142,281.25')).length-1,2);
 for(const amount of ['157','72,500','11,382,500','79','80'])assert.ok(sent.includes(isolate(amount)));
 assert.equal(sent.replace(/\u2066`([^`]+)`\u2069/g,'$1'),raw);
 assert.deepEqual(sent.match(/[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?/g),raw.match(/[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?/g));
 assert.equal(formatWhatsAppPost(sent),sent);
});
test('preserves existing numeric inline code, percentages and installment ranges',()=>{
 const raw='مقدم 5% ودفعة `226,875` جنيه، القسط من 142,281.25 إلى 142,282 جنيه';
 const sent=formatWhatsAppPost(raw);
 for(const value of ['5%','226,875','142,281.25','142,282'])assert.ok(sent.includes(isolate(value)));
 assert.equal(formatWhatsAppPost(sent),sent);
 assert.throws(()=>formatWhatsAppPost(''));
});
