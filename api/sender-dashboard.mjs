import {admin,privateHeaders,safeOrigin} from '../src/admin.mjs';
import {database} from '../src/db.mjs';
import {cairoDate} from '../src/offer-client.mjs';
import {validId,validGroup,validSettings} from '../src/sender-settings.mjs';
import {importDirectory} from '../src/import-groups.mjs';
import {requestConnectionControl} from '../src/connection-control.mjs';
import {triggerConnection} from '../src/connection-trigger.mjs';
import {whatsappStatus} from '../src/whatsapp-status.mjs';
export function createSenderDashboard({dbFactory=database,authorize=admin,trigger=triggerConnection}={}){return async function handler(req,res){
 privateHeaders(res);
 try{
  if(!['GET','POST'].includes(req.method))return res.status(405).json({ok:false});
  if(req.method==='POST'&&!safeOrigin(req))return res.status(403).json({ok:false});
  const sql=dbFactory();if(!await authorize(req,sql))return res.status(401).json({ok:false});
  if(req.method==='GET'){
   await sql`UPDATE wa_link_state SET qr_data_url=NULL,qr_expires_at=NULL WHERE id=1 AND qr_expires_at<=now()`;
   const [settings]=await sql`SELECT w.auto_enabled,w.manual_enabled,w.gap_min,w.gap_max,w.daily_limit,c.daily_time::text FROM wa_sender_settings w CROSS JOIN campaign_settings c WHERE w.id=1 AND c.id=1`;
   const [wa]=await sql`SELECT linked,detail,heartbeat_at,qr_data_url,qr_expires_at,copy_engine,copy_detail,copy_checked_at,cloud_run_at,cloud_success_at,cloud_result,cloud_error,cloud_mode,connection_enabled,session_ready,last_connected_at,control_generation::text FROM wa_link_state WHERE id=1`;
   const [control]=await sql`SELECT kind,result,attempts,done_at,retry_at FROM wa_commands WHERE kind IN ('disconnect','link') AND generation=${wa.control_generation}::bigint ORDER BY id DESC LIMIT 1`;
   const online=Boolean(wa?.heartbeat_at&&Date.now()-new Date(wa.heartbeat_at).getTime()<60000);
   const directory=await sql`SELECT jid,subject,updated_at FROM whatsapp_group_directory WHERE active ORDER BY subject`;
   const [sync]=await sql`SELECT count(*) FILTER(WHERE done_at IS NULL)::int AS pending,max(done_at) AS last_completed FROM wa_commands WHERE kind='refresh-groups'`;
   const groups=await sql`SELECT g.id::text,g.name,g.enabled,g.provider_group_id AS jid,g.permission_verified_at IS NOT NULL AS permitted,s.paused,
    (SELECT status FROM wa_jobs j WHERE j.group_id=g.id AND j.campaign_date=${cairoDate()}::date AND j.kind='auto' ORDER BY id DESC LIMIT 1) AS today_status,
    (SELECT status FROM wa_jobs j WHERE j.group_id=g.id AND j.kind='test' ORDER BY id DESC LIMIT 1) AS test_status,
    (SELECT error FROM wa_jobs j WHERE j.group_id=g.id AND j.campaign_date=${cairoDate()}::date ORDER BY id DESC LIMIT 1) AS last_error
    FROM broker_groups g LEFT JOIN broker_group_schedule_drafts s ON s.group_id=g.id ORDER BY g.name LIMIT 500`;
   const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
   const cloud={last_run:wa?.cloud_run_at,last_success:wa?.cloud_success_at,result:wa?.cloud_result,mode:wa?.cloud_mode,
    stale:Boolean(settings.auto_enabled&&clock>=settings.daily_time.slice(0,5)&&(!wa?.cloud_success_at||Date.now()-new Date(wa.cloud_success_at)>20*60000))};
   return res.status(200).json({ok:true,settings,cloud,connection:{enabled:wa.connection_enabled,session_ready:wa.session_ready,control:control||null,last_connected_at:wa.last_connected_at,...whatsappStatus(wa,online,control)},copy:{engine:wa?.copy_engine||'template',detail:wa?.copy_detail||'not_configured',checked_at:wa?.copy_checked_at},online,linked:online&&wa?.linked,detail:online?wa.detail:'sender_offline',qr:online&&new Date(wa?.qr_expires_at)>new Date()?wa.qr_data_url:null,qr_expires_at:wa.qr_expires_at,directory,groups,sync});
  }
  const b=req.body||{};
  if(b.action==='disconnect'||b.action==='qr'){
   const [pending]=b.action==='qr'?await sql`SELECT c.id::text,c.kind,c.generation::text,c.result,r.heartbeat_at FROM wa_commands c JOIN wa_link_state r ON c.generation=r.control_generation WHERE c.kind='link' AND c.done_at IS NULL AND c.attempts<3 ORDER BY c.id DESC LIMIT 1`:[];
   const command=pending||await requestConnectionControl(sql,b.action==='qr'?'link':'disconnect');
   const active=pending&&['processing','waiting_scan'].includes(pending.result)&&pending.heartbeat_at&&Date.now()-new Date(pending.heartbeat_at)<30000;
   const started=active||await trigger(req);
   if(!active)await sql`UPDATE wa_commands SET result=${started?'starting':'dispatch_deferred'},retry_at=now() WHERE id=${command.id} AND done_at IS NULL AND (result IS NULL OR result IN ('failed','dispatch_deferred','starting'))`;
   return res.status(202).json({ok:true,status:started?'starting':'queued',command:{id:command.id,kind:command.kind,generation:command.generation}});
  }
  if(b.action==='import-groups')return res.status(200).json({ok:true,...await importDirectory(sql)});
  if(b.action==='settings'){
   if(!validSettings(b))return res.status(400).json({ok:false,status:'invalid_settings'});
   const rows=await sql`UPDATE wa_sender_settings SET auto_enabled=${b.auto},manual_enabled=${b.manual},gap_min=${b.min},gap_max=${b.max},daily_limit=${b.limit}
    WHERE id=1 AND (NOT ${b.auto||b.manual} OR EXISTS(SELECT 1 FROM wa_link_state r WHERE r.id=1 AND r.connection_enabled AND r.session_ready
    AND NOT EXISTS(SELECT 1 FROM wa_commands c WHERE c.generation=r.control_generation AND c.kind IN ('disconnect','link') AND c.done_at IS NULL))) RETURNING id`;
   return res.status(rows.length?200:409).json({ok:rows.length===1,status:rows.length?'saved':'connection_required'});
  }
  if(b.action==='refresh'){
   await sql`INSERT INTO wa_commands(kind) SELECT 'refresh-groups' WHERE NOT EXISTS(SELECT 1 FROM wa_commands WHERE done_at IS NULL)`;
   return res.status(200).json({ok:true});
  }
  if(b.action==='group'){
   if(!validGroup(b))return res.status(400).json({ok:false,status:'invalid_group'});
   // A single SQL statement makes the mapping, permission, and schedule atomic.
   const rows=await sql`WITH changed AS (
    UPDATE broker_groups SET provider_group_id=${b.jid},
    permission_verified_at=CASE WHEN provider_group_id IS DISTINCT FROM ${b.jid}::text THEN NULL WHEN ${b.permitted} AND ${b.jid}::text IS NOT NULL THEN COALESCE(permission_verified_at,now()) ELSE NULL END,
    enabled=CASE WHEN provider_group_id IS DISTINCT FROM ${b.jid}::text THEN false ELSE ${b.enabled} END
    WHERE id=${b.groupId}::bigint AND (${b.jid}::text IS NULL OR EXISTS(SELECT 1 FROM whatsapp_group_directory WHERE jid=${b.jid} AND active)) RETURNING id),
    remapped AS (UPDATE wa_jobs j SET jid=${b.jid},updated_at=now() FROM changed c
     WHERE j.group_id=c.id AND ${b.jid}::text IS NOT NULL AND j.status IN ('pending','retry')
     AND NOT EXISTS(SELECT 1 FROM wa_attempts a WHERE a.job_id=j.id AND a.network_started) RETURNING j.id)
    INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused) SELECT id,'11:00'::time,${b.paused} FROM changed ON CONFLICT(group_id) DO UPDATE SET paused=EXCLUDED.paused,updated_at=now() RETURNING group_id`;
   return res.status(rows.length?200:400).json({ok:rows.length===1});
  }
  if(b.action==='groups'){
   if(!Array.isArray(b.groups)||!b.groups.length||b.groups.length>500||!b.groups.every(validGroup)||new Set(b.groups.map(g=>g.groupId)).size!==b.groups.length)return res.status(400).json({ok:false,status:'invalid_groups'});
   const payload=JSON.stringify(b.groups.map(g=>({group_id:g.groupId,jid:g.jid,enabled:g.enabled,permitted:g.permitted,paused:g.paused})));
   // Bulk toggles never remap recipients. Lock every target before checking the
   // expected mapping, then save all flags together or leave the batch unchanged.
   const rows=await sql`WITH requested AS MATERIALIZED (
    SELECT * FROM jsonb_to_recordset(${payload}::jsonb) AS x(group_id bigint,jid text,enabled boolean,permitted boolean,paused boolean)),
   locked AS MATERIALIZED (
    SELECT g.id,g.provider_group_id FROM broker_groups g JOIN requested r ON r.group_id=g.id ORDER BY g.id FOR UPDATE OF g),
   valid AS (
    SELECT count(*)=${b.groups.length} AND COALESCE(bool_and(l.provider_group_id IS NOT DISTINCT FROM r.jid
     AND (r.jid IS NULL OR EXISTS(SELECT 1 FROM whatsapp_group_directory d WHERE d.jid=r.jid AND d.active))),false) AS ok
    FROM locked l JOIN requested r ON r.group_id=l.id),
   changed AS (
    UPDATE broker_groups g SET enabled=r.enabled,
     permission_verified_at=CASE WHEN r.permitted AND r.jid IS NOT NULL THEN COALESCE(g.permission_verified_at,now()) ELSE NULL END
    FROM requested r,valid v WHERE v.ok AND g.id=r.group_id RETURNING g.id)
   INSERT INTO broker_group_schedule_drafts(group_id,daily_time,paused)
    SELECT c.id,'11:00'::time,r.paused FROM changed c JOIN requested r ON r.group_id=c.id
    ON CONFLICT(group_id) DO UPDATE SET paused=EXCLUDED.paused,updated_at=now() RETURNING group_id`;
   return res.status(rows.length===b.groups.length?200:409).json({ok:rows.length===b.groups.length,status:rows.length===b.groups.length?'saved':'groups_changed_refresh',updated:rows.length});
  }
  if(b.action==='test'){
   if(!validId(b.groupId))return res.status(400).json({ok:false});
   const rows=await sql`INSERT INTO wa_jobs(group_id,campaign_date,kind,jid)
    SELECT g.id,${cairoDate()}::date,'test',g.provider_group_id FROM broker_groups g
    JOIN whatsapp_group_directory d ON d.jid=g.provider_group_id AND d.active
    CROSS JOIN wa_sender_settings w WHERE g.id=${b.groupId}::bigint AND g.enabled AND g.permission_verified_at IS NOT NULL AND w.id=1 AND w.manual_enabled
    ON CONFLICT DO NOTHING RETURNING id`;
   return res.status(rows.length?200:409).json({ok:rows.length===1,status:rows.length?'queued':'disabled_or_pending'});
  }
  return res.status(400).json({ok:false});
 }catch(e){return res.status(e.code==='23505'?409:503).json({ok:false,status:e.code==='23505'?'group_already_linked':'sender_unavailable'});}
};}
export default createSenderDashboard();
