import test from 'node:test';
import assert from 'node:assert/strict';
import {jobAuthorized,runPrepareJob} from '../src/prepare-job.mjs';
const now=new Date('2026-11-28T10:00:00Z'),secret='a'.repeat(32);
test('job requires a configured strong secret',()=>{assert.equal(jobAuthorized('Bearer '+secret,secret),true);assert.equal(jobAuthorized('Bearer short','short'),false);assert.equal(jobAuthorized('Bearer '+secret+'x',secret),false);assert.equal(jobAuthorized(undefined,secret),false);assert.equal(jobAuthorized('Bearer '+secret,undefined),false);});
test('disabled job never touches offer provider',async()=>{const result=await runPrepareJob({now,sql:async()=>[{generation_enabled:false}],clientFactory:()=>{throw Error('must not call')}});assert.deepEqual(result,{status:'disabled',date:'2026-11-28'});});
test('existing day is not generated again',async()=>{const result=await runPrepareJob({now,sql:async(s)=>s.join('').includes('campaign_settings')?[{generation_enabled:true}]:[{ready:1}],clientFactory:()=>{throw Error('must not call')}});assert.equal(result.status,'already_prepared');});
test('verified campaign persists only once via unique day',async()=>{const sql=async(s)=>s.join('').includes('campaign_settings')?[{generation_enabled:true}]:[];const result=await runPrepareJob({now,sql,env:{OFFER_API_BASE_URL:'https://example.invalid',OFFER_API_TOKEN:secret},clientFactory:()=>({}),history:async()=>[],prepare:async(_,args)=>({date:args.date,pdf:new Uint8Array([1])}),save:async(c)=>({created:c.date==='2026-11-28'})});assert.equal(result.status,'prepared');});
test('scheduled preparation delegates to reviewed queue and never falls back to random generation',async()=>{
 let activations=0;
 const result=await runPrepareJob({now,scheduled:true,sql:async()=>[{generation_enabled:true,daily_time:'00:00'}],clientFactory:()=>({reviewed:true}),
  prepare:()=>{throw Error('must not generate randomly');},
  activate:async({date,client})=>{activations++;assert.equal(date,'2026-11-28');assert.equal(client.reviewed,true);return {status:'campaign_identity_conflict'};}});
 assert.equal(result.status,'campaign_identity_conflict');assert.equal(activations,1);
});
