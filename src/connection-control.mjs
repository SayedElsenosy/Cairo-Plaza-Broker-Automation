export async function requestConnectionControl(sql,kind){
 if(!['disconnect','link'].includes(kind))throw Error('invalid_connection_action');
 const [row]=await sql`WITH paused AS (
  UPDATE wa_sender_settings SET auto_enabled=false,manual_enabled=false WHERE id=1 RETURNING id),
 state AS (
  UPDATE wa_link_state SET connection_enabled=false,control_generation=control_generation+1,
   linked=false,qr_data_url=NULL,qr_expires_at=NULL,detail=${kind==='link'?'link_requested':'disconnect_requested'},updated_at=now()
  WHERE id=1 AND EXISTS(SELECT 1 FROM paused) RETURNING control_generation),
 superseded AS (
  UPDATE wa_commands SET done_at=now(),result='superseded' WHERE done_at IS NULL AND kind IN ('disconnect','link') RETURNING id)
 INSERT INTO wa_commands(kind,generation) SELECT ${kind},control_generation FROM state RETURNING id::text,kind,generation::text`;
 if(!row)throw Error('connection_state_missing');
 return row;
}
export async function connectionGuard(sql,generation,{allowDisabled=false}={}){
 const [state]=await sql`SELECT control_generation::text,connection_enabled FROM wa_link_state WHERE id=1`;
 if(!state||String(state.control_generation)!==String(generation)||!allowDisabled&&!state.connection_enabled)throw Error('connection_control_changed');
}
