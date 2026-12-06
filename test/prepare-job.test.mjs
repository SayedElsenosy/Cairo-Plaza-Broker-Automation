import test from 'node:test';
import assert from 'node:assert/strict';
import {jobAuthorized,runPrepareJob} from '../src/prepare-job.mjs';
const now=new Date('2026-11-28T10:00:00Z'),secret='a'.repeat(32);
test('job requires a configured strong secret',()=>{assert.equal(jobAuthorized('Bearer '+secret,secret),true);assert.equal(jobAuthorized('Bearer short','short'),false);assert.equal(jobAuthorized('Bearer '+secret+'x',secret),false);assert.equal(jobAuthorized(undefined,secret),false);assert.equal(jobAuthorized('Bearer '+secret,undefined),false);});
test('disabled job never touches offer provider',async()=>{const result=await runPrepareJob({now,sql:async()=>[{generation_enabled:false}],clientFactory:()=>{throw Error('must not call')}});assert.deepEqual(result,{status:'disabled',date:'2026-11-28'});});
test('existing day is not generated again',async()=>{const result=await runPrepareJob({now,sql:async(s)=>s.join('').includes('campaign_settings')?[{generation_enabled:true}]:[{ready:1}],clientFactory:()=>{throw Error('must not call')}});assert.equal(result.status,'already_prepared');});
test('verified campaign persists only once via unique day',async()=>{const sql=async(s)=>s.join('').includes('campaign_settings')?[{generation_enabled:true}]:[];const result=await runPrepareJob({now,sql,env:{OFFER_API_BASE_URL:'https://example.invalid',OFFER_API_TOKEN:secret},clientFactory:()=>({}),history:async()=>[],prepare:async(_,args)=>({date:args.date,pdf:new Uint8Array([1])}),save:async(c)=>({created:c.date==='2026-11-28'})});assert.equal(result.status,'prepared');});
test('scheduled preparation starts within the hour before the global time',async()=>{
 let automations=0;
 const make=instant=>runPrepareJob({now:new Date(instant),scheduled:true,env:{BROKER_DAILY_START_DATE:'2026-11-28'},
  sql:async(s)=>s.join('').includes('campaign_settings')?[{generation_enabled:true,daily_time:'11:00'}]:[],
  clientFactory:()=>({configured:true}),
  automatic:async({date,client})=>{automations++;assert.equal(date,'2026-11-28');assert.equal(client.configured,true);return {status:'activated'};}});
 assert.equal((await make('2026-11-28T07:59:00Z')).status,'not_due');
 assert.equal((await make('2026-11-28T08:07:00Z')).status,'activated');
 assert.equal(automations,1);
});
test('explicit reviewed campaign for today is not replaced by automation',async()=>{
 const r=await runPrepareJob({now,scheduled:true,sql:async(s)=>s.join('').includes('campaign_settings')?[{generation_enabled:true,daily_time:'11:00'}]:[{id:1}],
  clientFactory:()=>{throw Error('no offer network');}});
 assert.equal(r.status,'waiting_reviewed_campaign');
});

test('rollout date blocks accidental same-day automation',async()=>{
 const r=await runPrepareJob({now,scheduled:true,env:{BROKER_DAILY_START_DATE:'2026-11-29'},
  sql:async(s)=>s.join('').includes('campaign_settings')?[{generation_enabled:true,daily_time:'11:00'}]:[],
  clientFactory:()=>{throw Error('should not reach provider');}});
 assert.equal(r.status,'automatic_not_started');
});
