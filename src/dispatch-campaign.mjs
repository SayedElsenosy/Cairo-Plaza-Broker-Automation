import {hasApprovedPdfTemplate} from './approved-pdf-templates.mjs';
// A daily row alone is never authority to send: it must match the saved campaign.
export async function readDispatchCampaign(date,sql){
 const [row]=await sql`SELECT c.id::text,c.campaign_date::text AS date,c.unit_code AS code,c.floor,
 c.snapshot_hash AS "snapshotHash",c.summary_hash AS "summaryHash",c.payment_plan_id AS "planId",
 c.post,c.status,c.queue_id::text AS "queueId",c.queue_version AS "queueVersion",q.name,
 COALESCE(q.message_draft->>'kind'='automatic_daily',false) AS automatic, COALESCE(q.snapshot->>'project','cairo-plaza') AS "projectId"
 FROM campaigns c JOIN campaign_queue q ON q.id=c.queue_id
 WHERE c.campaign_date=${date}::date AND c.status IN ('prepared','approved')
 AND q.status='activated' AND q.activated_date=c.campaign_date AND q.version=c.queue_version
 AND q.post=c.post AND q.unit_code=c.unit_code AND q.floor=c.floor AND q.payment_plan_id=c.payment_plan_id
 AND q.snapshot_hash=c.snapshot_hash AND q.summary_hash=c.summary_hash
 AND (q.start_date=c.campaign_date OR NOT EXISTS(SELECT 1 FROM campaign_queue today WHERE today.start_date=c.campaign_date AND today.status='scheduled' AND today.id<>q.id))`;
 return row&&hasApprovedPdfTemplate(row.projectId??'cairo-plaza')?row:null;
}
export function sameDispatch(a,b){
 return Boolean(a&&b&&a.queueId===b.queueId&&a.queueVersion===b.queueVersion&&Boolean(a.automatic)===Boolean(b.automatic)&&(a.projectId||'cairo-plaza')===(b.projectId||'cairo-plaza')&&a.post===b.post&&a.code===b.code&&a.floor===b.floor&&a.planId===b.planId&&a.snapshotHash===b.snapshotHash&&a.summaryHash===b.summaryHash);
}
