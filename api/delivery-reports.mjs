import {admin,privateHeaders} from '../src/admin.mjs';
import {database} from '../src/db.mjs';
import {cairoDate} from '../src/offer-client.mjs';
import {workerErrorLabel} from '../src/worker-errors.mjs';
import {readDispatchCampaign} from '../src/dispatch-campaign.mjs';
const statuses=new Set(['all','sent','failed','uncertain','retry','pending','expired','sending','preparing']);
export function createDeliveryReports({dbFactory=database,authorize=admin,now=()=>new Date()}={}){
 return async(req,res)=>{
  privateHeaders(res);
  if(req.method!=='GET')return res.status(405).json({ok:false});
  try{
   const sql=dbFactory();if(!await authorize(req,sql))return res.status(401).json({ok:false});
   const url=new URL(req.url,'https://dashboard.invalid'),today=cairoDate(now()),date=url.searchParams.get('date')||today;
   const status=url.searchParams.get('status')||'all',scope=url.searchParams.get('scope')||'active',search=(url.searchParams.get('search')||'').trim(),page=Number(url.searchParams.get('page')||1);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!statuses.has(status)||!['active','inactive','all'].includes(scope)||search.length>100||!Number.isInteger(page)||page<1||page>10000)return res.status(400).json({ok:false});
   const summary=await sql`SELECT j.status,count(*)::int AS count FROM wa_jobs j JOIN broker_groups g ON g.id=j.group_id
    WHERE j.campaign_date=${date}::date AND (${scope}='all' OR (${scope}='active')=(g.enabled AND g.permission_verified_at IS NOT NULL AND g.provider_group_id=j.jid
     AND EXISTS(SELECT 1 FROM broker_group_schedule_drafts s WHERE s.group_id=g.id AND NOT s.paused)
     AND EXISTS(SELECT 1 FROM whatsapp_group_directory d WHERE d.jid=j.jid AND d.active))) GROUP BY j.status`;
   const [runtime]=await sql`SELECT r.connection_enabled,r.session_ready,r.last_connected_at,r.last_socket_code,r.cloud_mode,r.cloud_result,r.cloud_error,r.cloud_run_at,r.cloud_success_at,r.next_send_at,w.auto_enabled,w.manual_enabled,w.gap_min,w.gap_max,w.daily_limit,c.daily_time::text,
    EXISTS(SELECT 1 FROM campaigns WHERE campaign_date=${today}::date AND status IN ('prepared','approved')) AS campaign_ready
    FROM wa_link_state r CROSS JOIN wa_sender_settings w CROSS JOIN campaign_settings c WHERE r.id=1 AND w.id=1 AND c.id=1`;
   const [total]=await sql`SELECT count(*)::int AS count FROM wa_jobs j JOIN broker_groups g ON g.id=j.group_id WHERE j.campaign_date=${date}::date AND (${status}='all' OR j.status=${status}) AND position(lower(${search}) in lower(g.name))>0 AND (${scope}='all' OR (${scope}='active')=(g.enabled AND g.permission_verified_at IS NOT NULL AND g.provider_group_id=j.jid AND EXISTS(SELECT 1 FROM broker_group_schedule_drafts scheduled WHERE scheduled.group_id=g.id AND NOT scheduled.paused) AND EXISTS(SELECT 1 FROM whatsapp_group_directory directory WHERE directory.jid=j.jid AND directory.active)))`;
   const rows=await sql`SELECT j.id::text,g.name AS group_name,j.kind,j.status,j.error,j.attempts,j.preflight_failures,j.retry_at,j.updated_at,j.message_id,(g.enabled AND g.permission_verified_at IS NOT NULL AND g.provider_group_id=j.jid AND COALESCE(s.paused=false,false) AND COALESCE(d.active,false)) AS group_active,COALESCE(j.campaign_unit_code,c.unit_code) AS unit_code,
    CASE WHEN j.kind='test' THEN '✅ اختبار ربط كايرو بلازا — تم بناءً على طلب مسؤول النظام.' ELSE COALESCE(j.sent_text,j.campaign_post,c.post) END AS message,
    CASE WHEN j.kind='auto' AND j.campaign_post IS NOT NULL AND j.campaign_queue_id IS NULL THEN 'حملة يومية قديمة غير مرتبطة بحملة محفوظة' ELSE COALESCE(sentq.name,currentq.name) END AS campaign_name,
    j.kind='auto' AND j.campaign_post IS NOT NULL AND (j.campaign_queue_id IS NULL OR j.campaign_queue_id IS DISTINCT FROM c.queue_id OR j.campaign_snapshot_hash IS DISTINCT FROM c.snapshot_hash OR j.campaign_post IS DISTINCT FROM c.post) AS campaign_mismatch,
    (SELECT max(finished_at) FROM wa_attempts WHERE job_id=j.id AND status='sent') AS sent_at,
    COALESCE((SELECT json_agg(a ORDER BY a.id) FROM (SELECT id::text,status,network_started,created_at,finished_at FROM wa_attempts WHERE job_id=j.id ORDER BY id DESC LIMIT 20) a),'[]'::json) AS history,
    CASE WHEN j.status NOT IN ('pending','retry') THEN NULL
     WHEN NOT r.connection_enabled THEN 'الرقم مفصول أو طلب الربط قيد التنفيذ'
     WHEN NOT r.session_ready THEN 'جلسة واتساب تحتاج ربطًا'
     WHEN j.kind='auto' AND NOT w.auto_enabled THEN 'الإرسال التلقائي مقفول'
     WHEN j.kind='test' AND NOT w.manual_enabled THEN 'اختبار الإرسال اليدوي مقفول'
     WHEN NOT g.enabled THEN 'الجروب غير مفعّل'
     WHEN g.permission_verified_at IS NULL THEN 'تصريح النشر غير مؤكد'
     WHEN g.provider_group_id IS DISTINCT FROM j.jid THEN 'تغير ربط الجروب'
     WHEN NOT COALESCE(d.active,false) THEN 'الجروب غير متاح في دليل الحساب الحالي'
     WHEN j.kind='auto' AND COALESCE(s.paused,true) THEN 'الجروب موقوف مؤقتًا'
     WHEN (SELECT count(*) FROM wa_attempts WHERE campaign_date=${date}::date AND network_started)>=w.daily_limit THEN 'تم بلوغ الحد اليومي'
     WHEN j.retry_at>now() THEN 'بانتظار موعد إعادة المحاولة'
     WHEN r.next_send_at>now() THEN 'بانتظار الفاصل بين الرسائل'
     WHEN j.kind='auto' AND NOT EXISTS(SELECT 1 FROM campaigns WHERE campaign_date=${date}::date AND status IN ('prepared','approved')) THEN 'لا توجد حملة مجهزة لهذا اليوم'
     WHEN j.kind='auto' AND (c.queue_id IS NULL OR currentq.status<>'activated' OR currentq.version IS DISTINCT FROM c.queue_version) THEN 'الحملة اليومية لا تطابق حملة محفوظة؛ تم منع الإرسال'
     WHEN j.kind='auto' AND cset.daily_time>(now() AT TIME ZONE 'Africa/Cairo')::time THEN 'بانتظار موعد البداية اليومي'
     ELSE 'في الطابور؛ بانتظار تشغيل العامل والاتصال بواتساب' END AS waiting_reason
    FROM wa_jobs j JOIN broker_groups g ON g.id=j.group_id
    LEFT JOIN campaigns c ON c.campaign_date=j.campaign_date LEFT JOIN campaign_queue currentq ON currentq.id=c.queue_id LEFT JOIN campaign_queue sentq ON sentq.id=j.campaign_queue_id LEFT JOIN broker_group_schedule_drafts s ON s.group_id=g.id LEFT JOIN whatsapp_group_directory d ON d.jid=j.jid
    CROSS JOIN wa_link_state r CROSS JOIN wa_sender_settings w CROSS JOIN campaign_settings cset
    WHERE r.id=1 AND w.id=1 AND cset.id=1 AND j.campaign_date=${date}::date AND (${status}='all' OR j.status=${status}) AND position(lower(${search}) in lower(g.name))>0 AND (${scope}='all' OR (${scope}='active')=(g.enabled AND g.permission_verified_at IS NOT NULL AND g.provider_group_id=j.jid AND EXISTS(SELECT 1 FROM broker_group_schedule_drafts scheduled WHERE scheduled.group_id=g.id AND NOT scheduled.paused) AND EXISTS(SELECT 1 FROM whatsapp_group_directory directory WHERE directory.jid=j.jid AND directory.active)))
    ORDER BY j.updated_at DESC,j.id DESC LIMIT 20 OFFSET ${(page-1)*20}`;
   const runs=await sql`SELECT id::text,mode,result,error,github_run_id,started_at,finished_at FROM wa_worker_runs WHERE (started_at AT TIME ZONE 'Africa/Cairo')::date=${date}::date ORDER BY id DESC LIMIT 15`;
   for(const run of runs){run.reason=workerErrorLabel(run.error);run.url=/^\d+$/.test(run.github_run_id||'')?'https://github.com/SayedElsenosy/Cairo-Plaza-Broker-Automation/actions/runs/'+run.github_run_id:null;}
   runtime.error_label=workerErrorLabel(runtime.cloud_error);
   runtime.campaign_ready=Boolean(await readDispatchCampaign(today,sql));
   return res.status(200).json({ok:true,today,date,scope,summary,runtime,rows,runs,total:total.count,page,pages:Math.max(1,Math.ceil(total.count/20))});
  }catch{return res.status(503).json({ok:false,status:'reports_unavailable'});}
 };
}
export default createDeliveryReports();
