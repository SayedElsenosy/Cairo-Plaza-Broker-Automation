import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{dispatchScheduled} from '../scheduler/worker.mjs';
const token='github_pat_synthetic_test_credential';
const event={cron:'*/5 * * * *',scheduledTime:1000};
test('external scheduler defaults closed and has no public execution endpoint',async()=>{
 assert.equal((await worker.fetch()).status,404);
 assert.deepEqual(await dispatchScheduled(event,{}, {fetchImpl:()=>{throw Error('must not fetch')}}),{status:'disabled'});
 await assert.rejects(()=>dispatchScheduled({...event,cron:'unknown'},{ENABLED:'true'}),/unsupported/);
 await assert.rejects(()=>dispatchScheduled(event,{ENABLED:'true',GITHUB_DISPATCH_TOKEN:'ghp_existing_broad_token'}),/dedicated/);
});
test('only dispatches main workflows; dry-run remains the default and secrets never enter logs',async()=>{
 const calls=[],logs=[];
 const deps={fetchImpl:async(url,options)=>{assert.equal(options.redirect,'manual');calls.push({url,options});return {status:204};},log:x=>logs.push(x)};
 await dispatchScheduled(event,{ENABLED:'true',GITHUB_DISPATCH_TOKEN:token},deps);
 assert.match(calls[0].url,/Cairo-Plaza-Broker-Automation\/actions\/workflows\/send.yml\/dispatches$/);
 assert.deepEqual(JSON.parse(calls[0].options.body),{ref:'main',inputs:{dry_run:'true'}});
 assert.equal(calls[0].options.redirect,'manual');
 assert.ok(!JSON.stringify(logs).includes(token));
 await dispatchScheduled(event,{ENABLED:'true',DRY_RUN:'false',GITHUB_DISPATCH_TOKEN:token},deps);
 assert.equal(JSON.parse(calls[1].options.body).inputs.dry_run,'false');
 const prep={...event,cron:'7 * * * *'};
 assert.equal((await dispatchScheduled(prep,{ENABLED:'true',GITHUB_DISPATCH_TOKEN:token},deps)).status,'dry_run_preparation_skipped');
 await dispatchScheduled(prep,{ENABLED:'true',DRY_RUN:'false',GITHUB_DISPATCH_TOKEN:token},deps);
 assert.match(calls[2].url,/prepare-daily.yml\/dispatches$/);
 assert.deepEqual(JSON.parse(calls[2].options.body),{ref:'main'});
});
test('dispatch failure is visible and never logs response bodies or repeats a potentially accepted request',async()=>{
 let n=0;
 await assert.rejects(()=>dispatchScheduled(event,{ENABLED:'true',GITHUB_DISPATCH_TOKEN:token},{fetchImpl:async()=>{n++;return {status:403};},log:()=>{}}),/http_403/);
 assert.equal(n,1);
 await assert.rejects(()=>dispatchScheduled(event,{ENABLED:'true',GITHUB_DISPATCH_TOKEN:token},{fetchImpl:async()=>({status:302}),log:()=>{}}),/http_302/);
 await assert.rejects(()=>dispatchScheduled(event,{ENABLED:'true',GITHUB_DISPATCH_TOKEN:token},{fetchImpl:async()=>{throw Error(token)},log:()=>{}}),e=>e.message==='github_dispatch_network_failed');
});
test('accepts GitHub 200 run details and does not retry an accepted response with unreadable details',async()=>{
 let n=0;const logs=[];
 const env={ENABLED:'true',GITHUB_DISPATCH_TOKEN:token};
 const result=await dispatchScheduled(event,env,{fetchImpl:async()=>{n++;return {status:200,json:async()=>({workflow_run_id:42,private:token})};},log:x=>logs.push(x)});
 assert.equal(result.run_id,42);assert.equal(n,1);assert.ok(!JSON.stringify(logs).includes(token));
 const unreadable=await dispatchScheduled(event,env,{fetchImpl:async()=>{n++;return {status:200,json:async()=>{throw Error(token)}};},log:x=>logs.push(x)});
 assert.equal(unreadable.status,200);assert.equal(n,2);assert.ok(!JSON.stringify(logs).includes(token));
});
