import {neon} from '@neondatabase/serverless';
export function database(){if(!process.env.DATABASE_URL)throw Error('Database not configured');return neon(process.env.DATABASE_URL);}
export async function checkDatabase(sql=database()){const rows=await sql`SELECT 1 AS ready FROM campaign_settings WHERE id=1`;return rows.length===1;}
export async function recentHistory(sql=database()){return sql`SELECT campaign_date::text AS date,unit_code AS code,floor FROM campaigns WHERE status IN ('prepared','approved') AND campaign_date >= CURRENT_DATE-365 ORDER BY campaign_date DESC`;}
export async function savePrepared(c,sql=database()){
 if(!c||typeof c.post!=='string'||!c.pdf||!c.snapshotHash||!c.snapshot||c.snapshot.code!==c.code||c.snapshot.floor!==c.floor)throw Error('Verified campaign required');
 const rows=await sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,post) VALUES(${c.date},${c.code},${c.floor},${c.snapshotHash},${c.post}) ON CONFLICT(campaign_date) DO NOTHING RETURNING id`;
 return {created:rows.length===1};
}
