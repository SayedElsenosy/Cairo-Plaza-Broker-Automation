import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {initAuthCreds,BufferJSON,proto} from '@whiskeysockets/baileys';
export function cipher(keyText){
 const key=Buffer.from(keyText||'','base64');
 if(key.length!==32)throw Error('SESSION_ENCRYPTION_KEY must be 32 bytes in base64');
 return {
  seal(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);const bytes=Buffer.concat([c.update(JSON.stringify(value,BufferJSON.replacer)),c.final()]);return ['v1',iv.toString('base64'),c.getAuthTag().toString('base64'),bytes.toString('base64')].join('.');},
  open(value){const [v,iv,t,bytes]=value.split('.');if(v!=='v1')throw Error('Unsupported session encoding');const d=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64'));d.setAuthTag(Buffer.from(t,'base64'));return JSON.parse(Buffer.concat([d.update(Buffer.from(bytes,'base64')),d.final()]).toString(),BufferJSON.reviver);}
 };
}
export async function useDbAuthState(sql,key,onError=()=>{}){
 const box=cipher(key);let queue=Promise.resolve();
 const serial=fn=>{const result=queue.then(fn);queue=result.catch(()=>onError());return result;};
 const read=async(type,id)=>{const [row]=await sql`SELECT value FROM wa_auth_state WHERE category=${type} AND id=${id}`;return row?box.open(row.value):null;};
 const write=async(db,type,id,value)=>{if(value==null){await db`DELETE FROM wa_auth_state WHERE category=${type} AND id=${id}`;return;}await db`INSERT INTO wa_auth_state(category,id,value) VALUES(${type},${id},${box.seal(value)}) ON CONFLICT(category,id) DO UPDATE SET value=EXCLUDED.value`;};
 // A corrupt session or wrong key must fail visibly, never silently reset credentials.
 const creds=await read('creds','main')||initAuthCreds();
 return {state:{creds,keys:{
  get:async(type,ids)=>{await queue;const result={};for(const id of ids){let value=await read(type,id);if(type==='app-state-sync-key'&&value)value=proto.Message.AppStateSyncKeyData.fromObject(value);result[id]=value;}return result;},
  set:data=>serial(()=>sql.transaction(async db=>{for(const [type,entries] of Object.entries(data))for(const [id,value] of Object.entries(entries))await write(db,type,id,value);}))
 }},saveCreds:()=>{const snapshot=JSON.parse(JSON.stringify(creds,BufferJSON.replacer),BufferJSON.reviver);return serial(()=>write(sql,'creds','main',snapshot));},flush:()=>queue};
}
