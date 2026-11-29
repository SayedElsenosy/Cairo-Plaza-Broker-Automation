// A partial/empty provider response must never disable the entire directory.
export async function syncDirectory(sql,values){
 const groups=values.filter(g=>typeof g.id==='string'&&/^\d+(?:-\d+)?@g\.us$/.test(g.id));
 return sql.transaction(async db=>{
  const [previous]=await db`SELECT count(*)::int AS n FROM whatsapp_group_directory WHERE active`;
  const complete=groups.length>0&&groups.length>=previous.n*0.7;
  if(complete)await db`UPDATE whatsapp_group_directory SET active=false`;
  for(const g of groups)await db`INSERT INTO whatsapp_group_directory(jid,subject,participants,active)
   VALUES(${g.id},${g.subject||g.id},${g.participants?.length||0},true)
   ON CONFLICT(jid) DO UPDATE SET subject=EXCLUDED.subject,participants=EXCLUDED.participants,active=true,updated_at=now()`;
  return {count:groups.length,partial:!complete};
 });
}
