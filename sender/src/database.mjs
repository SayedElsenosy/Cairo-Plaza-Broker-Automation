import pg from 'pg';
export function tag(client){
 const sql=(parts,...values)=>client.query(parts.reduce((s,p,i)=>s+(i?'$'+i:'')+p,''),values).then(r=>r.rows);
 sql.transaction=async fn=>{
  const conn=await client.connect();
  try{await conn.query('BEGIN');const result=await fn(tag(conn));await conn.query('COMMIT');return result;}
  catch(e){await conn.query('ROLLBACK');throw e;}finally{conn.release();}
 };
 return sql;
}
export async function openDatabase(url,onLockLoss=()=>process.exit(1)){
 const pool=new pg.Pool({connectionString:url,max:4,connectionTimeoutMillis:15000,query_timeout:20000,keepAlive:true});
 pool.on('error',()=>onLockLoss());
 const lock=await pool.connect();
 lock.on('error',()=>onLockLoss());
 const {rows}=await lock.query('SELECT pg_try_advisory_lock(1890912805,5258945) AS acquired');
 if(!rows[0].acquired){lock.release();await pool.end();throw Error('Another sender is already running');}
 return {sql:tag(pool),heartbeat:()=>lock.query('SELECT 1'),close:async()=>{lock.release();await pool.end();}};
}
