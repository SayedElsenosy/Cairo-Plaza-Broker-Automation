import {neon} from '@neondatabase/serverless';
export function database(){if(!process.env.DATABASE_URL)throw Error('Database not configured');return neon(process.env.DATABASE_URL);}
export async function checkDatabase(sql=database()){const rows=await sql`SELECT 1 AS ready FROM campaign_settings WHERE id=1`;return rows.length===1;}
export async function recentHistory(sql=database()){return sql`SELECT campaign_date::text AS date,unit_code AS code,floor FROM campaigns WHERE status IN ('prepared','approved') AND campaign_date >= CURRENT_DATE-365 ORDER BY campaign_date DESC`;}
export async function savePrepared(c,sql=database()){
 if(!c||typeof c.post!=='string'||!c.pdf||!c.snapshotHash||!c.summaryHash||!c.snapshot?.plan?.id||!c.snapshot||c.snapshot.code!==c.code||c.snapshot.floor!==c.floor)throw Error('Verified campaign required');
 if(c.queueId){const rows=await sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,post,payment_plan_id,summary_hash,queue_id) VALUES(${c.date},${c.code},${c.floor},${c.snapshotHash},${c.post},${c.snapshot.plan.id},${c.summaryHash},${c.queueId}::bigint) ON CONFLICT(campaign_date) DO NOTHING RETURNING id`;return {created:rows.length===1};}
 const rows=await sql`INSERT INTO campaigns(campaign_date,unit_code,floor,snapshot_hash,post,payment_plan_id,summary_hash) VALUES(${c.date},${c.code},${c.floor},${c.snapshotHash},${c.post},${c.snapshot.plan.id},${c.summaryHash}) ON CONFLICT(campaign_date) DO NOTHING RETURNING id`;
 return {created:rows.length===1};
}

export async function readCampaign(date,sql=database()){const [row]=await sql`SELECT campaign_date::text AS date,unit_code AS code,floor,snapshot_hash AS "snapshotHash",summary_hash AS "summaryHash",payment_plan_id AS "planId",post,status FROM campaigns WHERE campaign_date=${date}::date`;return row??null;}
