import test from 'node:test';import assert from 'node:assert/strict';
import {createOfferClient} from '../src/offer-client.mjs';
import {brokerSnapshot,brokerSchedule,createArabicOfferPdf} from '../src/vendor/offer-engine.mjs';
const date='2026-11-30',unit={code:'NODE-TEST',floor:'1',type:'Retail',area:'121',price:'18150000',status:'Available',sourceHeaders:['Price per sqm','Out Area','Price per sqm ( Out area )'],sourceCells:['150','','']};
const plan={projectId:'cairo-plaza',id:'eighty',name:'80 months',downPaymentPct:'1.25',months:80,maintenancePct:'6',startOffsetMonths:1,installmentIntervalMonths:1,discountPct:'0',secondDownPaymentPct:'0',secondDownOffsetMonths:0,quarterlyEndAtTerm:false,ordinaryInstallmentRebate:'0',deliveryMonths:null,deliveryCollectionEnabled:false,deliveryCollectionPct:'0'};
const config={baseUrl:'https://example.invalid',token:'x'.repeat(40)};
test('Node input preserves exact schedule, rates and rejects unreconciled stock',async()=>{
 const client=createOfferClient({...config,fetchImpl:async url=>{assert.equal(url.searchParams.get('format'),'node-v1');return Response.json({format:'node-v1',date,plan,units:[unit,{...unit,code:'BROKEN',price:'1'},{...unit,code:'SOLD',status:'Reserved'}]});}});
 const [row,...extra]=await client.inventory(date,plan.id);assert.equal(extra.length,0);assert.equal(row.totalMinor,1815000000);assert.equal(row.pricePerMeterMinor,15000000);assert.equal(row.plan.payments.find(p=>p.kind==='down_payment').amountMinor,22687500);assert.equal(row.plan.payments.filter(p=>p.kind==='installment').length,79);
 await assert.rejects(client.inventory(date,'different'),/plan differs/);
 const schedule=brokerSchedule(unit,plan,new Date(date+'T12:00:00Z'));
 const pdf=await createArabicOfferPdf({company:'Cairo Plaza',project:'Cairo Plaza',unit,issuedAt:date,floor:null,location:null,schedules:[schedule]});
 assert.equal(Buffer.from(pdf).subarray(0,5).toString(),'%PDF-');assert.ok(pdf.length>20000);
});
test('PDF input cannot be rendered when source hash differs from verified preview',async()=>{
 const client=createOfferClient({...config,fetchImpl:async()=>Response.json({language:'ar',offer:{}},{headers:{'x-offer-snapshot-sha256':'b'.repeat(64)}})});
 await assert.rejects(client.pdf({date,code:unit.code,floor:'first',snapshotHash:'a'.repeat(64),snapshot:{plan:{id:plan.id}}}),/snapshot differs/);
});
test('source capacity failures keep safe stage and code, never response text',async()=>{
 const client=createOfferClient({...config,fetchImpl:async()=>Response.json({error_code:1102,error:'sensitive provider detail'},{status:503})});
 await assert.rejects(client.inventory(date,plan.id),e=>e.stage==='inventory'&&e.providerStatus===503&&e.providerCode===1102&&!e.message.includes('sensitive'));
});
