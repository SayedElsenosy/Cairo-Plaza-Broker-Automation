import makeWASocket,{DisconnectReason,makeCacheableSignalKeyStore,Browsers,fetchLatestWaWebVersion} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import {useDbAuthState} from './auth-state.mjs';
import {syncDirectory} from './group-directory.mjs';
import {connectionGuard} from '../../src/connection-control.mjs';
import {resolveWhatsAppVersion} from './wa-version.mjs';
import {formatWhatsAppPost} from '../../src/whatsapp-format.mjs';
export function createWhatsApp({sql,key,fatal,generation,allowDisabled=false,syncGroups=true,allowQr=true,socketFactory=makeWASocket,authFactory=useDbAuthState,versionLookup=fetchLatestWaWebVersion}){
 const qrRefreshMs=20000;
 const logger=pino({level:'silent'});let sock,linked=false,stopped=false,retry=0,timer,auth,groupTimer,invalidSession=false,lastCloseCode;
 let events=Promise.resolve();
 const enqueue=fn=>{events=events.then(fn).catch(()=>fatal('whatsapp_state_write_failed'));};
 async function publish(detail,qr=null){await sql`UPDATE wa_link_state SET linked=${linked},detail=${detail},qr_data_url=${qr},qr_expires_at=${qr?new Date(Date.now()+qrRefreshMs):null},session_ready=CASE WHEN ${detail}='connected' THEN true ELSE session_ready END,updated_at=now() WHERE id=1 AND control_generation=${generation}::bigint`;}
 async function refreshGroups(){
  if(!linked)throw Error('whatsapp_disconnected');
  const groups=Object.values(await sock.groupFetchAllParticipating());
  const result=await syncDirectory(sql,groups);
  await sql`UPDATE wa_link_state SET directory_synced_at=now() WHERE id=1`;
  if(result.partial)console.error('group_sync_partial_directory_preserved');
  return groups.length;
 }
 const periodic=setInterval(()=>{if(syncGroups&&linked&&!stopped)scheduleGroupRefresh();},45*60000);
 function scheduleGroupRefresh(){if(!syncGroups||groupTimer||stopped)return;groupTimer=setTimeout(()=>{groupTimer=null;enqueue(async()=>{if(linked)try{await refreshGroups();}catch{console.error('group_sync_failed_will_retry');}});},3000);}
 async function assertGroup(jid){
  await connectionGuard(sql,generation);
  if(!linked||!sock)throw Error('whatsapp_disconnected');
  if(!jid.endsWith('@g.us'))throw Error('group_required');
  const m=await sock.groupMetadata(jid);const ids=[sock.user?.id,sock.user?.lid].filter(Boolean).map(id=>id.replace(/:\d+@/,'@'));
  const me=m.participants?.find(p=>ids.includes(p.id)||ids.includes(p.phoneNumber)||ids.includes(p.lid));
  if(!me||(m.announce&&!me.admin))throw Error('group_not_writable');
 }
 async function start(){
  if(stopped)return;
  if(generation===undefined){const [r]=await sql`SELECT control_generation::text FROM wa_link_state WHERE id=1`;generation=r.control_generation;}
  await connectionGuard(sql,generation,{allowDisabled});
  linked=false;await publish('connecting');
  const version=await resolveWhatsAppVersion(versionLookup);
  if(stopped)return;
  await connectionGuard(sql,generation,{allowDisabled});
  auth=await authFactory(sql,key,()=>fatal('session_write_failed'));
  if(stopped)return;
  const current=socketFactory({version,auth:{creds:auth.state.creds,keys:makeCacheableSignalKeyStore(auth.state.keys,logger)},logger,browser:Browsers.ubuntu('Cairo Plaza'),qrTimeout:qrRefreshMs,connectTimeoutMs:30000,defaultQueryTimeoutMs:30000,markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false});
  sock=current;
  current.ev.on('creds.update',()=>{if(current===sock&&!stopped)enqueue(()=>auth.saveCreds());});
  for(const name of ['groups.upsert','groups.update','group-participants.update'])current.ev.on(name,()=>{if(current===sock)scheduleGroupRefresh();});
  current.ev.on('connection.update',u=>{
   if(current!==sock)return;
   if(u.connection==='close'){linked=false;const code=u.lastDisconnect?.error?.output?.statusCode;lastCloseCode=Number.isInteger(code)?code:undefined;invalidSession=[DisconnectReason.loggedOut,DisconnectReason.badSession,DisconnectReason.forbidden].includes(code);}
   enqueue(async()=>{
    if(current!==sock||stopped)return;
    if(u.qr){
     if(allowQr)await publish('scan_qr',await QRCode.toDataURL(u.qr,{width:320,margin:2}));
     else{invalidSession=true;await sql`UPDATE wa_link_state SET session_ready=false WHERE id=1 AND control_generation=${generation}::bigint`;await publish('pairing_required');return;}
    }
    if(u.connection==='open'){
     linked=true;retry=0;lastCloseCode=undefined;await auth.saveCreds();await publish('connected');
     await sql`UPDATE wa_link_state SET last_connected_at=now(),last_socket_code=NULL WHERE id=1 AND control_generation=${generation}::bigint`;
     // Cloud runs reconnect often; refresh automatically at most every 45 min.
     const [s]=await sql`SELECT directory_synced_at FROM wa_link_state WHERE id=1`;
     if(syncGroups&&(!s?.directory_synced_at||Date.now()-new Date(s.directory_synced_at)>45*60000))
      try{await refreshGroups();}catch{console.error('group_sync_failed_will_retry');}
    }
    if(u.connection==='close'){
     const code=u.lastDisconnect?.error?.output?.statusCode;
     if(Number.isInteger(code))await sql`UPDATE wa_link_state SET last_socket_code=${code} WHERE id=1 AND control_generation=${generation}::bigint`;
     console.error(JSON.stringify({event:'whatsapp_connection_closed',code:Number.isInteger(code)?code:null}));
     await publish(code===DisconnectReason.loggedOut?'logged_out':'disconnected');
     // Never erase an existing session automatically after logout or auth failure.
     if([DisconnectReason.loggedOut,DisconnectReason.badSession,DisconnectReason.connectionReplaced,DisconnectReason.forbidden].includes(code))return;
     timer=setTimeout(()=>start().catch(()=>fatal('reconnect_failed')),Math.min(30000,1000*2**Math.min(retry++,5)));
    }
   });
  });
 }
 return {start,refreshGroups,assertGroup,isLinked:()=>linked,isSessionInvalid:()=>invalidSession,connectionFailure:()=>Number.isInteger(lastCloseCode)?'whatsapp_connection_closed_'+lastCloseCode:null,
  async logout(){await connectionGuard(sql,generation,{allowDisabled:true});if(!sock||!linked)throw Error('whatsapp_disconnected');await sock.logout('Owner requested disconnect');},
  async send(job,campaign,messageId,onText){
   await connectionGuard(sql,generation);
   if(!linked)throw Error('whatsapp_disconnected');
   if(job.kind==='test')return sock.sendMessage(job.jid,{text:'✅ اختبار ربط كايرو بلازا — تم بناءً على طلب مسؤول النظام.'},{messageId});
   const post=formatWhatsAppPost(campaign.post);
   const filePrefix=campaign.projectId?.replace(/[^a-z0-9-]/gi,'').slice(0,80)||'Cairo-Plaza';
   if(post.length<=1024)return sock.sendMessage(job.jid,{document:Buffer.from(campaign.pdf),mimetype:'application/pdf',fileName:`${filePrefix}-${campaign.date}.pdf`,caption:post},{messageId});
   const text=await sock.sendMessage(job.jid,{text:post},{messageId:messageId+'A'});await onText(text?.key?.id);
   await connectionGuard(sql,generation);
   return sock.sendMessage(job.jid,{document:Buffer.from(campaign.pdf),mimetype:'application/pdf',fileName:`${filePrefix}-${campaign.date}.pdf`},{messageId});
  },
  async stop(){stopped=true;linked=false;clearTimeout(timer);clearTimeout(groupTimer);clearInterval(periodic);sock?.end(undefined);await events;await auth?.flush();await publish('stopped');}
 };
}
