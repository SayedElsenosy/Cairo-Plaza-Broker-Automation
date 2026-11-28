import test from 'node:test';import assert from 'node:assert/strict';
import {chooseUnit,createDailyCampaign} from '../src/campaign.mjs';import {prepareDaily} from '../src/offer-client.mjs';import {fixture} from '../src/fixture.mjs';
const date='2026-11-28',units=['A','B','C','D'].map(code=>({...fixture,code}));
test('uniform random index covers every eligible unit and excludes last preview, recent and unavailable units',()=>{
 const history=[{code:'A',floor:fixture.floor,date:'2026-11-01'}];
 const list=[...units,{...fixture,code:'sold',status:'SOLD'}];
 for(const [i,expected] of ['B','D'].entries())assert.equal(chooseUnit(list,history,date,{exclude:[{code:'C',floor:fixture.floor}],randomIndex:n=>{assert.equal(n,2);return i;}}).code,expected);
 assert.throws(()=>chooseUnit([units[0]],history,date));
 assert.equal(chooseUnit([units[0]],[{code:'A',floor:fixture.floor,date:'2026-10-29'}],date).code,'A');
});
test('consecutive random previews differ and approval stays on the reviewed unit, ignoring a different random draw',async()=>{
 let random=0;const client={inventory:async()=>units,pdf:async c=>({snapshotHash:c.snapshotHash,contentType:'application/pdf',bytes:Buffer.from('%PDF-1.7')})};
 const first=await prepareDaily(client,{date,randomIndex:()=>random});assert.equal(first.code,'A');
 const second=await prepareDaily(client,{date,exclude:[{code:first.code,floor:first.floor}],randomIndex:()=>random});assert.equal(second.code,'B');
 const approved=await prepareDaily(client,{date,selection:{code:second.code,floor:second.floor},randomIndex:n=>{assert.equal(n,1);return 0;}});assert.equal(approved.code,second.code);assert.equal(approved.snapshotHash,second.snapshotHash);
 await assert.rejects(()=>prepareDaily(client,{date,selection:{code:'missing',floor:fixture.floor}}));
});
