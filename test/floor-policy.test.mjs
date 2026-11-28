import test from 'node:test';import assert from 'node:assert/strict';
import {resolveFloorPlans,floorInventory,commercialFloor} from '../src/payment-policy.mjs';
import {createOfferClient,prepareDaily,restoreCampaign} from '../src/offer-client.mjs';
import {createDailyCampaign} from '../src/campaign.mjs';import {fixture} from '../src/fixture.mjs';
const date='2026-11-28',plans=[{id:'five',name:'5% Over 5 Years',months:60,downPaymentPct:'5.0000',installmentIntervalMonths:3},{id:'eighty',name:'1.25% Over 80 Months',months:80,downPaymentPct:'1.2500',installmentIntervalMonths:1}];
const units=id=>['basement','ground','first','second','third','fourth','fifth','sixth'].map((floor,i)=>({...fixture,code:'U'+i,floor,plan:{...fixture.plan,id}}));
test('all floors use exact live plan terms; missing, ambiguous or substituted plans fail closed',async()=>{
 assert.equal(resolveFloorPlans(plans).commercial.id,'five');assert.throws(()=>resolveFloorPlans(plans.slice(0,1)));assert.throws(()=>resolveFloorPlans([...plans,plans[0]]));
 const rows=await floorInventory({plans:async()=>plans,inventory:async(d,p)=>units(p)},date);
 assert.equal(rows.length,8);for(const u of rows)assert.equal(u.plan.id,commercialFloor(u.floor)?'five':'eighty');
 await assert.rejects(()=>floorInventory({plans:async()=>plans,inventory:async()=>units('wrong')},date));
});
test('production client applies floor policy to both reads and PDF, disregards old global plan selection',async()=>{
 const reads=[],pdfs=[];const client=createOfferClient({baseUrl:'https://offers.invalid',token:'x'.repeat(40),fetchImpl:async(url,init)=>{
 if(url.pathname.endsWith('/marketing')){const b=JSON.parse(init.body);return Response.json({ok:true,post:'كايرو بلازا، اختيارات تبدأ من احتياج عميلك. تفاصيل الوحدة: '+b.required.map(id=>b.facts.find(f=>f.id===id).hint+' {{'+id+'}}').join(' · ')+'\nابعتلنا النشاط والمساحة المطلوبة، ونكمل معاك التفاصيل.'});}
 if(url.pathname.endsWith('/plans'))return Response.json({plans});
 if(url.pathname.endsWith('/inventory')){const id=url.searchParams.get('planId');reads.push(id);return Response.json({date,units:units(id)});}
 const body=JSON.parse(init.body);pdfs.push(body);return new Response('%PDF-1.7 test',{headers:{'content-type':'application/pdf','x-offer-snapshot-sha256':body.snapshotHash}});
 }});
 const c=await prepareDaily(client,{date,planId:'obsolete'});assert.equal(c.snapshot.plan.id,commercialFloor(c.floor)?'five':'eighty');assert.deepEqual(reads,['five','eighty','five','eighty']);assert.equal(pdfs[0].planId,c.snapshot.plan.id);
 assert.ok(!c.post.includes('{{'));
 const saved={...c,status:'prepared',planId:c.snapshot.plan.id};assert.equal((await restoreCampaign(client,saved,date)).post,c.post);
 await assert.rejects(()=>restoreCampaign(client,{...saved,planId:'obsolete'},date));
});
test('messages exclude removed copy and maintenance, while verified financial snapshot retains maintenance',async()=>{
 const rows=await floorInventory({plans:async()=>plans,inventory:async(d,p)=>units(p)},date);
 const u={...rows[2],plan:{...rows[2].plan,payments:[...rows[2].plan.payments,{kind:'maintenance',amountMinor:5000,dueDate:''}]}};
 for(let n=0;n<84;n++){
 const c=createDailyCampaign(u,new Date(Date.UTC(2026,10,28+n)).toISOString().slice(0,10),rows);
 assert.doesNotMatch(c.post,/صيانة|وديعة|تفاصيل جدول السداد حسب الأوفر المرفق|تواصلوا معنا لمراجعة الإتاحات|الأسعار والإتاحات قابلة للتحديث|ملخص الوحدات المتاحة حسب بيانات المشروع/);
 assert.equal(c.snapshot.plan.payments.at(-1).kind,'maintenance');assert.match(c.post,/4,020,000/);
 }
});
