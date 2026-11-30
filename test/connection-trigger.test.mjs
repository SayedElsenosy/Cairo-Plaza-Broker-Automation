import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT,exportJWK,createLocalJWKSet} from 'jose';
import {controlTrigger,verifyDashboard} from '../scheduler/control-trigger.mjs';
import {triggerConnection} from '../src/connection-trigger.mjs';
test('only signed production identity of this project can wake the worker',async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256');
 const jwk=await exportJWK(publicKey);jwk.kid='test-key';
 const keyForIssuer=()=>createLocalJWKSet({keys:[jwk]});
 const base={owner_id:'team_kiiBwj5J44iL1s9QTzzXbXkQ',project_id:'prj_U1bS1alMOmq4pvGcCaXHY5Ym9zjL',environment:'production'};
 const sign=claims=>new SignJWT({...base,...claims}).setProtectedHeader({alg:'RS256',kid:'test-key'}).setIssuer('https://oidc.vercel.com/sayed-elsenosys-projects').setAudience('https://vercel.com/sayed-elsenosys-projects').setSubject('owner:sayed-elsenosys-projects:project:cairo-plaza-broker-automation:environment:production').setIssuedAt().setNotBefore('0s').setExpirationTime('1m').sign(privateKey);
 await verifyDashboard(await sign({}),{keyForIssuer});
 for(const claims of [{project_id:'other-project'},{owner_id:'other-team'},{environment:'preview'}])await assert.rejects(()=>sign(claims).then(token=>verifyDashboard(token,{keyForIssuer})));
 await assert.rejects(()=>verifyDashboard('unsigned.invalid.token',{keyForIssuer}));
});
test('authenticated trigger dispatches management only; no secret, body or redirect leakage',async()=>{
 const request=dry=>new Request('https://scheduler.invalid/control',{method:'POST',headers:{Authorization:'Bearer signed-test'},body:JSON.stringify({dry_run:dry})});
 const env={ENABLED:'true',GITHUB_DISPATCH_TOKEN:'github_pat_synthetic'};
 assert.equal((await controlTrigger(request(false),env,{verify:async()=>{throw Error();}})).status,401);
 let calls=0;const logs=[];
 const fetchImpl=async(url,options)=>{
  calls++;assert.match(url,/connection.yml\/dispatches$/);assert.equal(options.redirect,'manual');
  assert.deepEqual(JSON.parse(options.body),{ref:'main',inputs:{dry_run:'false'}});
  return {status:204};
 };
 assert.equal((await controlTrigger(request(false),env,{verify:async()=>{},fetchImpl,log:x=>logs.push(x)})).status,202);
 assert.equal(calls,1);assert.ok(!JSON.stringify(logs).includes(env.GITHUB_DISPATCH_TOKEN));
 assert.equal((await controlTrigger(request(false),env,{verify:async()=>{},fetchImpl:async()=>({status:302}),log:()=>{}})).status,503);
 assert.equal((await controlTrigger(new Request('https://scheduler.invalid/'),env)).status,404);
});
test('dashboard uses injected identity server-side; trigger failure safely defers without exposing tokens',async()=>{
 const req={headers:{'x-vercel-oidc-token':'synthetic.signed.token'}};
 let calls=0;
 assert.equal(await triggerConnection(req,{fetchImpl:async(url,options)=>{
  calls++;assert.match(url,/cairo-plaza-broker-scheduler.*\/control$/);assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer synthetic.signed.token');
  assert.deepEqual(JSON.parse(options.body),{dry_run:false});return {status:202};
 }}),true);
 assert.equal(await triggerConnection({headers:{}},{fetchImpl:()=>{throw Error('must not call')}}),false);
 assert.equal(await triggerConnection(req,{fetchImpl:async()=>({status:503})}),false);assert.equal(calls,1);
});
