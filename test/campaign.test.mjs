import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,chooseUnit,verifyOffer} from '../src/campaign.mjs';
const unit={project:'cairo-plaza',status:'AVAILABLE',code:'DEMO',revision:'1',floor:'third',type:'restaurant',area:60,pricePerMeterMinor:10300000,outdoorArea:35,outdoorPricePerMeterMinor:3433300,totalMinor:738165500,plan:{id:'p',payments:[{kind:'down_payment',amountMinor:73816550,dueDate:'2026-11-28'},{kind:'installment',amountMinor:664348950,dueDate:'2027-02-28'}]}};
const date='2026-11-28';
test('Arabic copy contains matching outdoor rate and total',()=>{const c=createCampaign(unit,date);assert.match(c.post,/Third Floor/);assert.match(c.post,/34,333/);assert.match(c.post,/7,381,655/);});
test('reject unavailable or inconsistent units',()=>{assert.throws(()=>createCampaign({...unit,status:'SOLD'},date));assert.throws(()=>createCampaign({...unit,totalMinor:1},date));});
test('rotate unit selection',()=>assert.equal(chooseUnit([unit,{...unit,code:'B'},{...unit,code:'C',status:'SOLD'}],[{code:'DEMO',date:'2026-11-27',floor:'third'}],date).code,'B'));
test('reject outdated inventory or PDF metadata',()=>{const c=createCampaign(unit,date);const o={snapshotHash:c.snapshotHash,contentType:'application/pdf',bytes:Buffer.from('%PDF-1.7 demo')};assert.equal(verifyOffer(c,o,unit).post,c.post);assert.throws(()=>verifyOffer(c,o,{...unit,revision:'2'}));assert.throws(()=>verifyOffer(c,{...o,snapshotHash:'bad'},unit));});
test('rotate intros',()=>assert.notEqual(createCampaign(unit,date).post,createCampaign(unit,'2026-11-29').post));
test('reject impossible calendar dates',()=>assert.throws(()=>createCampaign(unit,'2026-02-30')));

test('automatic selection takes the smallest unit on each floor and rotates floors',()=>{
 const stock=[
  {...unit,code:'T-100',area:100},
  {...unit,code:'T-55',area:55},
  {...unit,code:'G-120',floor:'ground',area:120},
  {...unit,code:'G-75',floor:'ground',area:75},
 ];
 const opt={smallestPerFloor:true,randomIndex:()=>0};
 assert.equal(chooseUnit(stock,[],date,opt).code,'T-55');
 assert.equal(chooseUnit(stock,[],date,{...opt,exclude:[{code:'T-55',floor:'third',date:'2026-11-27'}]}).code,'G-75');
 assert.equal(chooseUnit(stock,[],date,{...opt,exclude:[{code:'G-75',floor:'ground',date:'2026-11-20'},{code:'T-55',floor:'third',date:'2026-11-27'}]}).code,'G-120');
});
