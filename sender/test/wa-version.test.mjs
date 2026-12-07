import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveWhatsAppVersion} from '../src/wa-version.mjs';
import {workerError} from '../../src/worker-errors.mjs';

test('uses the currently resolved revision without mutating the resolver result',async()=>{
 const v=[2,3000,1056670190];
 const actual=await resolveWhatsAppVersion(async ({signal})=>{
  assert.ok(signal instanceof AbortSignal);
  return {version:v,isLatest:true};
 });
 assert.deepEqual(actual,v);
 assert.notStrictEqual(actual,v);
});
test('does not use a fallback, malformed data, or an errored lookup',async()=>{
 for(const lookup of [
  async()=>({version:[2,3000,1043857760],isLatest:false}),
  async()=>({version:[2,3000,'1056'],isLatest:true}),
  async()=>undefined,
  async()=>{throw Error('upstream error');}
 ]){
  await assert.rejects(resolveWhatsAppVersion(lookup),e=>workerError(e)==='whatsapp_web_version_unavailable');
 }
});
