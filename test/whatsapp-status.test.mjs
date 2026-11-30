import test from 'node:test';
import assert from 'node:assert/strict';
import {whatsappStatus} from '../src/whatsapp-status.mjs';
const saved={connection_enabled:true,session_ready:true,linked:false,detail:'stopped',cloud_result:'idle'};
test('saved session stays idle even while the stopped worker heartbeat is fresh',()=>{
 for(const online of [true,false]){
  const state=whatsappStatus(saved,online);
  assert.equal(state.status,'idle');assert.match(state.label,/محفوظة/);assert.doesNotMatch(state.label,/غير متصل/);
 }
});
test('connection failure is distinct from pairing, idle and a live socket',()=>{
 const failed=whatsappStatus({...saved,cloud_result:'failed',cloud_error:'whatsapp_connection_timeout'},true);
 assert.equal(failed.status,'connection_error');assert.match(failed.description,/مهلة/);assert.match(failed.label,/محفوظة/);
 assert.equal(whatsappStatus({...saved,linked:true},true).status,'connected');
 assert.equal(whatsappStatus({...saved,linked:true},false).status,'idle');
 assert.equal(whatsappStatus({...saved,detail:'cloud_connecting',cloud_result:'running'},true).status,'connecting');
 assert.equal(whatsappStatus({...saved,cloud_result:'failed',cloud_error:'worker_failed'},false).status,'idle');
 assert.equal(whatsappStatus({...saved,session_ready:false},true).status,'needs_link');
 assert.equal(whatsappStatus({...saved,connection_enabled:false},true).status,'disconnected');
 assert.equal(whatsappStatus(saved,true,{kind:'link',done_at:null}).status,'linking');
 assert.equal(whatsappStatus(saved,true,{kind:'disconnect',done_at:null}).status,'disconnecting');
});
