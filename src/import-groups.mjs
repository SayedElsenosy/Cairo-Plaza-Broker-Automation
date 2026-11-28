import {groupName} from './groups.mjs';
export function planGroupImports(directory,existing){
 const jids=new Set(existing.map(g=>g.jid)),names=new Set(existing.map(g=>g.name.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()));
 const result=[];
 for(const g of directory){
  if(jids.has(g.jid))continue;
  const base=groupName(String(g.subject||'').slice(0,100))||'جروب واتساب';let name=base,n=2;
  while(names.has(name.toLowerCase())){name=base+' ('+n+')';n++;}
  names.add(name.toLowerCase());jids.add(g.jid);result.push({name,jid:g.jid});
 }
 return result;
}
export async function importDirectory(sql){
 const directory=await sql`SELECT jid,subject FROM whatsapp_group_directory WHERE active ORDER BY jid`;
 const existing=await sql`SELECT name,provider_group_id AS jid FROM broker_groups`;
 const rows=planGroupImports(directory,existing);
 const imported=await sql`WITH added AS (
  INSERT INTO broker_groups(name,provider_group_id,enabled,permission_verified_at)
  SELECT r.name,r.jid,false,NULL FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(name text,jid text)
  WHERE EXISTS(SELECT 1 FROM whatsapp_group_directory d WHERE d.jid=r.jid AND d.active)
  ON CONFLICT DO NOTHING RETURNING id)
  INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) SELECT id,'11:00'::time,true FROM added RETURNING group_id`;
 return {imported:imported.length,total:directory.length};
}
