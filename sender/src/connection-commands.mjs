import {connectionGuard} from '../../src/connection-control.mjs';
export async function runConnectionCommand({db,makeWhatsApp,signal,wait}){
 const sql=db.sql;
 const [command]=await sql`SELECT c.id,c.kind,COALESCE(c.generation,r.control_generation)::text AS generation,c.attempts FROM wa_commands c CROSS JOIN wa_link_state r
  WHERE r.id=1 AND c.done_at IS NULL AND c.retry_at<=now() AND c.attempts<3
  AND ((c.kind IN ('disconnect','link') AND c.generation=r.control_generation) OR
   (c.kind='refresh-groups' AND r.connection_enabled AND r.session_ready))
  ORDER BY (c.kind IN ('disconnect','link')) DESC,c.id DESC LIMIT 1`;
 if(!command)return 'control_idle';
 const generation=command.generation;
 const guard=async()=>{if(signal?.aborted)throw Error('worker_stopped');await db.heartbeat();await connectionGuard(sql,generation,{allowDisabled:true});};
 let wa,heartbeat;
 async function stop(){const active=wa;wa=null;if(active)await active.stop();}
 async function phase(result){await sql`UPDATE wa_commands SET result=${result} WHERE id=${command.id} AND done_at IS NULL`;}
 try{
  await guard();
  await sql`UPDATE wa_commands SET attempts=attempts+1,result='processing' WHERE id=${command.id} AND done_at IS NULL`;
  heartbeat=setInterval(()=>Promise.resolve().then(async()=>{
   await guard();await sql`UPDATE wa_link_state SET heartbeat_at=now(),qr_data_url=CASE WHEN qr_expires_at<=now() THEN NULL ELSE qr_data_url END,qr_expires_at=CASE WHEN qr_expires_at<=now() THEN NULL ELSE qr_expires_at END WHERE id=1 AND control_generation=${generation}::bigint`;
  }).catch(()=>stop().catch(()=>{})),10000);
  const [state]=await sql`SELECT session_ready FROM wa_link_state WHERE id=1`;
  if(command.kind==='refresh-groups'){
   wa=await makeWhatsApp({generation,allowQr:false,syncGroups:false});
   await wa.start();await wait(wa,{timeoutMs:60000,signal,guard});
   await guard();await wa.refreshGroups();await stop();
   await sql`UPDATE wa_commands SET done_at=now(),result='ok' WHERE id=${command.id} AND done_at IS NULL`;
   return 'groups_refreshed';
  }
  if(state.session_ready){
   wa=await makeWhatsApp({generation,allowDisabled:true,syncGroups:false,allowQr:false});
   await wa.start();
   try{await wait(wa,{timeoutMs:60000,signal,guard});await guard();await wa.logout();}
   catch(e){if(e.message!=='session_invalid')throw e;}
   await stop();
  }
  await guard();
  await sql.transaction(async tx=>{
   await tx`SELECT id FROM wa_link_state WHERE id=1 FOR UPDATE`;
   await connectionGuard(tx,generation,{allowDisabled:true});
   await tx`DELETE FROM wa_auth_state`;
   await tx`UPDATE whatsapp_group_directory SET active=false`;
   await tx`UPDATE wa_link_state SET session_ready=false,linked=false,qr_data_url=NULL,qr_expires_at=NULL,directory_synced_at=NULL,connection_enabled=${command.kind==='link'},detail=${command.kind==='link'?'connecting':'disconnected_by_user'},updated_at=now() WHERE id=1 AND control_generation=${generation}::bigint`;
  });
  if(command.kind==='link'){
   await phase('waiting_scan');
   wa=await makeWhatsApp({generation,syncGroups:false});
   await wa.start();
   await wait(wa,{timeoutMs:180000,signal,guard});
   await guard();
   await sql`UPDATE wa_link_state SET session_ready=true,qr_data_url=NULL,qr_expires_at=NULL WHERE id=1 AND control_generation=${generation}::bigint`;
   try{await wa.refreshGroups();}catch{
    await sql`INSERT INTO wa_commands(kind) SELECT 'refresh-groups' WHERE NOT EXISTS(SELECT 1 FROM wa_commands WHERE kind='refresh-groups' AND done_at IS NULL)`;
   }
   await stop();
  }
  await guard();
  const result=command.kind==='link'?'linked':'disconnected';
  await sql`UPDATE wa_commands SET done_at=now(),result=${result} WHERE id=${command.id} AND done_at IS NULL`;
  return result;
 }catch(e){
  const superseded=e.message==='connection_control_changed';
  await sql`UPDATE wa_commands SET result=${superseded?'superseded':'failed'},done_at=CASE WHEN ${superseded} OR attempts>=3 THEN now() ELSE NULL END,retry_at=now()+interval '5 minutes' WHERE id=${command.id} AND done_at IS NULL`;
  return superseded?'control_superseded':'control_failed';
 }finally{
  clearInterval(heartbeat);
  try{await stop();}
  finally{await sql`UPDATE wa_link_state SET qr_data_url=NULL,qr_expires_at=NULL WHERE id=1 AND control_generation=${generation}::bigint`;}
 }
}
