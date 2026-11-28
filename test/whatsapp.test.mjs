import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyWhatsApp} from '../src/whatsapp.mjs';
const env={WHATSAPP_ACCESS_TOKEN:'test-secret',WHATSAPP_PHONE_NUMBER_ID:'123',WHATSAPP_GRAPH_VERSION:'v27.0'};
test('missing or malformed configuration never calls provider',async()=>{
 for(const config of [{},{...env,WHATSAPP_PHONE_NUMBER_ID:'../messages'}]){
  const result=await verifyWhatsApp({env:config,fetchImpl:()=>{throw Error('must not call')}});
  assert.notEqual(result.state,'account_verified');assert.equal(result.delivery,'disabled');
 }
});
test('verifies exact official asset with a read-only request, without returning credentials',async()=>{
 const result=await verifyWhatsApp({env,fetchImpl:async(url,options)=>{
  assert.equal(url,'https://graph.facebook.com/v27.0/123?fields=id,platform_type,is_on_biz_app');
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer test-secret');
  return {ok:true,json:async()=>({id:'123',platform_type:'CLOUD_API',is_on_biz_app:true})};
 }});
 assert.equal(result.state,'account_verified');assert.equal(result.coexistence,true);
 assert.equal(result.existingGroupImport,false);assert.equal(result.delivery,'disabled');
 assert.equal(JSON.stringify(result).includes('test-secret'),false);
});
test('errors, malformed replies, wrong assets and non-cloud accounts fail closed',async()=>{
 for(const data of [{id:'456',platform_type:'CLOUD_API',is_on_biz_app:true},{id:'123',platform_type:'ON_PREMISE',is_on_biz_app:false},{id:'123',platform_type:'CLOUD_API'},null]){
  const result=await verifyWhatsApp({env,fetchImpl:async()=>({ok:true,json:async()=>data})});
  assert.equal(result.state,'verification_failed');assert.equal(result.delivery,'disabled');
 }
 const result=await verifyWhatsApp({env,fetchImpl:async()=>{throw Error('test-secret')}});
 assert.equal(result.state,'verification_failed');assert.equal(JSON.stringify(result).includes('test-secret'),false);
});
