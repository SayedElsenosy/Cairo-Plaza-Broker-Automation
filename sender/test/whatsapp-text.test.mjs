import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createWhatsApp} from '../src/whatsapp.mjs';
import {composeAutomaticCaption} from '../../src/broker-caption.mjs';
import {formatWhatsAppPost} from '../../src/whatsapp-format.mjs';
test('caption and separate text deliver the identical protected numeric values; caption limit uses formatted size',async()=>{
 const calls=[],events=new EventEmitter();
 const sql=async()=>[{control_generation:'0',connection_enabled:true}];
 const wa=createWhatsApp({versionLookup:async()=>({version:[2,3000,123],isLatest:true}),sql,generation:'0',syncGroups:false,fatal:()=>assert.fail('unexpected session failure'),
  authFactory:async()=>({state:{creds:{},keys:{get:async()=>({}),set:async()=>{}}},saveCreds:async()=>{},flush:async()=>{}}),
  socketFactory:()=>({ev:events,end(){},sendMessage:async(jid,payload,options)=>{calls.push({jid,payload,options});return {key:{id:'mock-receipt'}};}})
 });
 try{
  await wa.start();events.emit('connection.update',{connection:'open'});await new Promise(resolve=>setImmediate(resolve));
  const raw='مقدم 142,281.25 جنيه وقسط 142,281.25 جنيه، إجمالي 11,382,500 جنيه للوحدة A/5TH/OFF/04';
  const c={post:raw,date:'2026-11-30',pdf:Buffer.from('%PDF-1.7')};
  await wa.send({kind:'auto',jid:'123456@g.us'},c,'TEST-ID',async()=>{});
  assert.equal(calls[0].payload.caption,formatWhatsAppPost(raw));assert.equal(c.post,raw);
  assert.ok(calls[0].payload.caption.includes('A/5TH/OFF/04'));
  const suffix=' 142,281.25 142,281.25';const longer='س'.repeat(1020-suffix.length)+suffix;
  assert.equal(longer.length,1020);assert.ok(formatWhatsAppPost(longer).length>1024);
  let textReceipt;
  await wa.send({kind:'auto',jid:'123456@g.us'},{...c,post:longer},'LONG-ID',async id=>{textReceipt=id;});
  assert.equal(calls[1].payload.text,formatWhatsAppPost(longer));assert.equal(calls[2].payload.caption,undefined);
  assert.equal(calls[2].payload.mimetype,'application/pdf');assert.equal(textReceipt,'mock-receipt');
  const caption=composeAutomaticCaption({project:'kawn',type:'Clinic',floor:'05-5th',area:37.29,plan:{downPayment:'473969.50',months:108}});
  await wa.send({kind:'auto',jid:'123456@g.us'},{...c,caption},'COPY-ID',async()=>assert.fail('must not send a separate text'));
  assert.equal(calls.length,4);assert.equal(calls[3].payload.caption,caption);
  assert.equal(calls[3].payload.mimetype,'application/pdf');
 }finally{await wa.stop();}
});
