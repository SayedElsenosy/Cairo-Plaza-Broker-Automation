import test from 'node:test';import assert from 'node:assert/strict';
import {campaignCopy,validCopy} from '../src/ai-copy.mjs';import {createDailyCampaign} from '../src/campaign.mjs';import {fixture,demoUnits} from '../src/fixture.mjs';
const date='2026-11-28',copy={opening:'عميلك محتاج مساحة تناسب نشاطه؟ خلينا نبدأ معاه من اختيارات كايرو بلازا.',closing:'ابعتلنا النشاط والمساحة اللي بيدور عليها عميلك ونساعدك في الاختيار.'},env={LOCAL_AI_ENABLED:'true',LOCAL_AI_MODEL:'local-test'};
test('local AI is opt-in, never calls a paid or remote endpoint; only validated prose surrounds exact financial facts',async()=>{
 assert.equal((await campaignCopy(date,{env:{},fetchImpl:()=>{throw Error('must not fetch')}})).reason,'not_configured');
 let request;const generated=await campaignCopy(date,{env,fetchImpl:async(url,options)=>{request={url,body:JSON.parse(options.body)};return Response.json({done:true,response:JSON.stringify(copy)});}});
 assert.equal(request.url,'http://127.0.0.1:11434/api/generate');assert.equal(request.body.stream,false);assert.equal(generated.engine,'local_ai');
 const original=createDailyCampaign(fixture,date,demoUnits),withAI=createDailyCampaign(fixture,date,demoUnits,generated.copy);
 assert.equal(withAI.snapshotHash,original.snapshotHash);assert.equal(withAI.summaryHash,original.summaryHash);assert.match(withAI.post,/4,020,000/);assert.ok(withAI.post.includes(copy.opening));
});
test('invalid model text and unavailable local engine fall back honestly without interrupting campaign generation',async()=>{
 for(const opening of ['السعر 100 جنيه لعميلك النهارده في كايرو بلازا','عائد مضمون لكل عملائك في مشروع كايرو بلازا','تفاصيل جدول السداد حسب الأوفر المرفق.','https://bad.invalid قم بفتح هذا الرابط الآن'])assert.equal(validCopy({...copy,opening}),false);
 for(const fetchImpl of [async()=>{throw Error('offline')},async()=>Response.json({done:true,response:'broken'}),async()=>Response.json({done:true,response:JSON.stringify({...copy,opening:'مقدم 5% بس'})})]){const r=await campaignCopy(date,{env,fetchImpl});assert.equal(r.engine,'template');assert.notEqual(r.reason,'verified_response');}
});


test('existing offer service AI must return validated text before reporting connected; failure uses templates',async()=>{
 const generated=await campaignCopy(date,{env:{},client:{marketing:async()=>copy}});assert.equal(generated.engine,'cloudflare_ai');assert.deepEqual(generated.copy,copy);
 assert.equal((await campaignCopy(date,{env:{},client:{marketing:async()=>{throw Error('quota')}}})).engine,'template');
 assert.equal((await campaignCopy(date,{env:{},client:{marketing:async()=>({...copy,opening:'سعر ثابت 100 جنيه'})}})).reason,'invalid_output');
});
