import {dueJob,createScheduler} from './scheduler.mjs';
import {cairoDate,createOfferClient} from '../../src/offer-client.mjs';
import {activateNextScheduled} from '../../src/campaign-queue.mjs';
import {connectionGuard} from '../../src/connection-control.mjs';
import {runConnectionCommand} from './connection-commands.mjs';
import {recoverApprovedCampaign} from './campaign-recovery.mjs';
import {workerError} from '../../src/worker-errors.mjs';

export function directDatabaseUrl(value){
 let url;try{url=new URL(value);}catch{throw Error('DATABASE_URL must be a direct PostgreSQL URL');}
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.hostname.includes('-pooler'))
  throw Error('A direct Neon DATABASE_URL is required; -pooler is forbidden');
 return value;
}
export async function purgeQr(sql){
 await sql`UPDATE wa_link_state SET qr_data_url=NULL,qr_expires_at=NULL WHERE id=1 AND qr_expires_at<=now()`;
}
export async function waitLinked(wa,{timeoutMs=90000,signal,guard=async()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const until=Date.now()+timeoutMs;
 while(!wa.isLinked()){
  if(signal?.aborted)throw Error('worker_stopped');
  if(wa.isSessionInvalid?.())throw Error('session_invalid');
  await guard();
  if(Date.now()>=until)throw Error(wa.connectionFailure?.()||'whatsapp_connection_timeout');
  await sleep(500);
 }
}
// Imports/socket creation are injected: dry-run and no-due paths cannot connect.
export async function runCloud({db,env,mode='send',dryRun=true,makeWhatsApp,signal,wait=waitLinked}){
 const sql=db.sql;
 const [run]=await sql`INSERT INTO wa_worker_runs(mode,github_run_id) VALUES(${dryRun?'dry-run':mode},${/^\d+$/.test(env.GITHUB_RUN_ID||'')?env.GITHUB_RUN_ID:null}) RETURNING id`;
 await purgeQr(sql);
 await sql`UPDATE wa_link_state SET cloud_run_at=now(),cloud_mode=${dryRun?'dry-run':mode},cloud_result='running',cloud_error=NULL WHERE id=1`;
 let wa,heartbeat;
 try{
  let result;
  if(mode==='manage'){
   if(dryRun){await sql`UPDATE wa_link_state SET cloud_success_at=now(),cloud_result='dry_run_controls' WHERE id=1`;return 'dry_run_controls';}
   result=await runConnectionCommand({db,makeWhatsApp,signal,wait});
   if(result==='control_failed')throw Error('connection_command_failed');
   await sql`UPDATE wa_link_state SET cloud_success_at=now(),cloud_result=${result} WHERE id=1`;
   return result;
  }
  const [connection]=await sql`SELECT control_generation::text,connection_enabled FROM wa_link_state WHERE id=1`;
  const guardConnection=()=>connectionGuard(sql,connection.control_generation);
  if(mode==='send'){
   if(!dryRun){
    await createScheduler({sql,wa:{},env,prepareEnabled:false}).initialize();
    if(env.SENDER_SEND_ENABLED==='true'){
     await recoverApprovedCampaign({sql,clientFactory:()=>createOfferClient({baseUrl:env.OFFER_API_BASE_URL,token:env.OFFER_API_TOKEN})});
     // Construct the offer client only if a saved campaign actually needs activation.
     const [q]=await sql`SELECT 1 FROM campaign_queue q CROSS JOIN wa_sender_settings w WHERE w.id=1 AND w.auto_enabled AND q.status='scheduled' AND q.start_date=${cairoDate()}::date LIMIT 1`;
     if(q)await activateNextScheduled({sql,client:createOfferClient({baseUrl:env.OFFER_API_BASE_URL,token:env.OFFER_API_TOKEN})});
    }
    await sql`UPDATE wa_jobs SET status='expired',updated_at=now() WHERE campaign_date<${cairoDate()}::date AND status IN ('pending','retry','preparing')`;
   }
   const job=await dueJob(sql,new Date(),{enqueue:!dryRun&&env.SENDER_SEND_ENABLED==='true'});
   if(dryRun)result=job?'dry_run_due':'dry_run_idle';
   else if(env.SENDER_SEND_ENABLED!=='true')result='send_disabled';
   else if(!connection.connection_enabled)result='connection_disabled';
   else if(!job){
    const [runtime]=await sql`SELECT session_ready FROM wa_link_state WHERE id=1`;
    const [queued]=await sql`SELECT 1 FROM wa_jobs WHERE campaign_date=${cairoDate()}::date AND status IN ('pending','retry') LIMIT 1`;
    result=queued&&!runtime?.session_ready?'waiting_whatsapp_link':'idle';
   }
   if(result){
    // A dry-run proves inspection only, never delivery readiness.
    await sql`UPDATE wa_link_state SET cloud_success_at=now(),cloud_result=${result} WHERE id=1`;
    return result;
   }
  }else if(!['link','probe'].includes(mode)||dryRun)throw Error('invalid_worker_mode');
  await sql`UPDATE wa_link_state SET heartbeat_at=now(),detail='cloud_connecting' WHERE id=1`;
  let heartbeatFailed=false;
  heartbeat=setInterval(()=>Promise.resolve().then(async()=>{
   await db.heartbeat();await guardConnection();await purgeQr(sql);
   await sql`UPDATE wa_link_state SET heartbeat_at=now() WHERE id=1`;
  }).catch(()=>{heartbeatFailed=true;wa?.stop().catch(()=>{});}),15000);
  wa=await makeWhatsApp({generation:connection.control_generation,allowQr:mode==='link',syncGroups:mode!=='probe'});
  await wa.start();
  await wait(wa,{timeoutMs:mode==='link'?240000:90000,signal,guard:guardConnection});
  if(signal?.aborted||heartbeatFailed)throw Error('worker_stopped');
  if(mode==='probe')result='connected_probe';
  else if(mode==='link'){
   // Manual linking is also the safe way to service a refresh while no send is due.
   const commands=await sql`SELECT id FROM wa_commands WHERE done_at IS NULL AND kind='refresh-groups' ORDER BY id`;
   if(commands.length){
    await wa.refreshGroups();
    await sql`UPDATE wa_commands SET done_at=now(),result='ok' WHERE done_at IS NULL AND kind='refresh-groups' AND id<=${commands.at(-1).id}`;
   }
   result='linked';
  }
  else{
   const scheduler=createScheduler({sql,wa,env,prepareEnabled:false,guard:async()=>{
    if(signal?.aborted||heartbeatFailed)throw Error('worker_stopped');
    await db.heartbeat();
    await guardConnection();
   }});
   await scheduler.initialize();
   result=await scheduler.tick()||'deferred';
  }
  clearInterval(heartbeat);
  await wa.stop();wa=null;
  await sql`UPDATE wa_link_state SET qr_data_url=NULL,qr_expires_at=NULL WHERE id=1`;
  await sql`UPDATE wa_link_state SET cloud_success_at=now(),cloud_result=${result} WHERE id=1`;
  return result;
 }catch(e){
  await sql`UPDATE wa_link_state SET cloud_result='failed',cloud_error=${workerError(e)} WHERE id=1`;
  throw e;
 }finally{
  clearInterval(heartbeat);
  try{await wa?.stop();}
  finally{
   // Also clear QR if flushing the session itself fails during shutdown.
   if(wa)await sql`UPDATE wa_link_state SET qr_data_url=NULL,qr_expires_at=NULL WHERE id=1`;
   await sql`UPDATE wa_worker_runs SET result=r.cloud_result,error=r.cloud_error,finished_at=now() FROM wa_link_state r WHERE wa_worker_runs.id=${run.id} AND r.id=1`;
  }
 }
}
