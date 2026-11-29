import test from 'node:test';import assert from 'node:assert/strict';import {nonce,same,valid,challenge,cookie,setCookie,safeOrigin,admin} from '../src/admin.mjs';
test('PKCE and cookie validation',()=>{const n=nonce();assert.ok(valid(n));assert.equal(challenge(n).length,43);assert.ok(same(n,n));assert.equal(same(n,nonce()),false);assert.equal(cookie({headers:{cookie:'x=a; x=b'}},'x'),'');assert.match(setCookie('__Host-broker_session',n,10),/HttpOnly; Secure; SameSite=Lax/);});
test('dashboard requests require valid session and same origin',async()=>{let count=0;const sql=async()=>{count++;return []};assert.equal(await admin({headers:{}},sql),false);assert.equal(count,0);assert.equal(await admin({headers:{cookie:'__Host-broker_session='+nonce()}},sql),false);assert.equal(count,1);assert.equal(safeOrigin({headers:{origin:'https://example.invalid'}}),false);});
test('configured dashboard origin replaces default and malformed configuration fails closed',()=>{
 const old=process.env.APP_ORIGIN;try{
 process.env.APP_ORIGIN='https://dashboard.example.com';
 assert.equal(safeOrigin({headers:{origin:'https://dashboard.example.com'}}),true);
 assert.equal(safeOrigin({headers:{origin:'https://cairo-plaza-broker-automation.vercel.app'}}),false);
 for(const bad of ['https://dashboard.example.com/path','garbage','https://user:pass@example.com']){
  process.env.APP_ORIGIN=bad;assert.equal(safeOrigin({headers:{origin:'https://dashboard.example.com'}}),false);
 }
 }finally{if(old===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=old;}
});
