import {cairoDate,restoreCampaign} from '../../src/offer-client.mjs';
import {prepareCatalog,renderCatalogPdf} from '../../src/catalog-campaign.mjs';
import {readDispatchCampaign,sameDispatch} from '../../src/dispatch-campaign.mjs';
import {previouslyOffered,automaticDraftKind} from '../../src/automatic-daily.mjs';

const businessConflict=e=>[404,409].includes(e?.providerStatus)||e?.message==='Saved campaign changed';
const validPdf=x=>x?.pdf&&Buffer.from(x.pdf).subarray(0,5).toString()==='%PDF-';
export async function recoverApprovedCampaign({sql,clientFactory,at=new Date(),verify=restoreCampaign,prepare=prepareCatalog,render=renderCatalogPdf}){
  const date=cairoDate(at);
  const [request]=await sql`SELECT original_queue_id::text,original_snapshot_hash FROM campaign_recovery_requests
       WHERE campaign_date=${date}::date AND state='armed' AND next_attempt_at<=now()`;
  if(!request)return 'idle';
  const old=await readDispatchCampaign(date,sql);
  const retry=async reason=>{
    await sql`UPDATE campaign_recovery_requests SET attempts=attempts+1,
      state=CASE WHEN attempts>=7 OR ${reason}='identity_changed' THEN 'blocked' ELSE 'armed' END,
      result=${reason},next_attempt_at=now()+interval '10 minutes',updated_at=now()
      WHERE campaign_date=${date}::date AND state='armed' AND original_queue_id=${request.original_queue_id}::bigint`;
    return reason;
  };
  if(!old?.automatic||old.queueId!==request.original_queue_id||old.snapshotHash!==request.original_snapshot_hash||
    !['nasa','aqmar','kawn','vida'].includes(old.projectId)) return retry('identity_changed');

  let replacement=null;
  try {
    const client=clientFactory();
    try{
      if(!validPdf(await verify(client,old,date)))return retry('source_unavailable');
    }catch(error){
      if(!businessConflict(error))return retry('source_unavailable');
      const history=await previouslyOffered(date,sql);
      replacement=await prepare({client,date,project:{id:old.projectId},history:[
        ...history.filter(x=>x.project===old.projectId),{code:old.code,floor:null,date,project:old.projectId}
      ],render});
      if(!replacement||!validPdf(replacement)||replacement.code===old.code||
        replacement.snapshot?.project!==old.projectId||replacement.date!==date||
        replacement.snapshot.code!==replacement.code||replacement.snapshot.floor!==replacement.floor||
        !replacement.snapshot.plan?.id||!replacement.post||!replacement.snapshotHash||!replacement.summaryHash) return retry('no_verified_replacement');
      const test={...old,code:replacement.code,floor:replacement.floor,planId:replacement.snapshot.plan.id,
        post:replacement.post,snapshotHash:replacement.snapshotHash,summaryHash:replacement.summaryHash};
      if(!validPdf(await verify(client,test,date)))return retry('source_unavailable');
    }
  }catch{return retry('source_unavailable');}

  return sql.transaction(async db=>{
    // The sender locks this same row before reserving a WA network attempt.
    const [settings]=await db`SELECT auto_enabled FROM wa_sender_settings WHERE id=1 FOR UPDATE`;
    const [live]=await db`SELECT original_queue_id::text,original_snapshot_hash FROM campaign_recovery_requests
      WHERE campaign_date=${date}::date AND campaign_date=(now() AT TIME ZONE 'Africa/Cairo')::date AND state='armed' FOR UPDATE`;
    if(!settings?.auto_enabled||live?.original_queue_id!==old.queueId||live.original_snapshot_hash!==old.snapshotHash||
      !sameDispatch(old,await readDispatchCampaign(date,db)))return 'activation_deferred';
    const [busy]=await db`SELECT 1 FROM wa_jobs WHERE campaign_date=${date}::date AND status IN ('preparing','sending') LIMIT 1`;
    if(busy)return 'activation_deferred';
    const targets=await db`SELECT j.id::text FROM wa_jobs j JOIN campaign_recovery_requests r ON r.campaign_date=j.campaign_date
      JOIN broker_groups g ON g.id=j.group_id AND g.provider_group_id=j.jid AND g.enabled AND g.permission_verified_at IS NOT NULL
      JOIN broker_group_schedule_drafts d ON d.group_id=g.id AND NOT d.paused
      JOIN whatsapp_group_directory w ON w.jid=j.jid AND w.active
      WHERE j.campaign_date=${date}::date AND j.id=ANY(r.target_job_ids) AND j.kind='auto' AND j.status IN ('pending','retry','failed')
      AND j.message_id IS NULL AND NOT EXISTS(
       SELECT 1 FROM wa_jobs other WHERE other.campaign_date=j.campaign_date AND other.group_id=j.group_id
       AND (other.message_id IS NOT NULL OR other.status IN ('sent','sending','uncertain')
         OR EXISTS(SELECT 1 FROM wa_attempts a WHERE a.job_id=other.id AND a.network_started)))
      FOR UPDATE OF j`;
    if(!targets.length){
      await db`UPDATE campaign_recovery_requests SET state='blocked',result='no_safe_targets',updated_at=now() WHERE campaign_date=${date}::date`;
      return 'no_safe_targets';
    }
    let queueId=old.queueId;
    if(replacement){
      const [q]=await db`INSERT INTO campaign_queue(name,start_date,status,version,unit_code,floor,payment_plan_id,
        snapshot,snapshot_hash,summary_hash,message_draft,post,generated_on,activated_date)
       VALUES(${'تصحيح حملة · '+replacement.snapshot.projectName.slice(0,75)+' · '+date},${date}::date,'activated',1,
        ${replacement.code},${replacement.floor},${replacement.snapshot.plan.id},${JSON.stringify(replacement.snapshot)}::jsonb,${replacement.snapshotHash},${replacement.summaryHash},
        ${JSON.stringify({kind:automaticDraftKind,recoveryOf:old.queueId})}::jsonb,${replacement.post},${date}::date,${date}::date) RETURNING id::text`;
      queueId=q.id;
      await db`UPDATE campaigns SET unit_code=${replacement.code},floor=${replacement.floor},payment_plan_id=${replacement.snapshot.plan.id},
       snapshot_hash=${replacement.snapshotHash},summary_hash=${replacement.summaryHash},post=${replacement.post},queue_id=${queueId}::bigint,queue_version=1,updated_at=now()
       WHERE campaign_date=${date}::date AND queue_id=${old.queueId}::bigint`;
      // Old PDF and identity stay attached to original sent jobs for reporting.
      await db`UPDATE campaign_queue SET status='needs_review',issue='replaced_for_unsent_only',updated_at=now()
       WHERE id=${old.queueId}::bigint AND status='activated'`;
    }
    const ids=targets.map(t=>t.id);
    await db`UPDATE wa_jobs SET status='pending',retry_at=now(),preflight_failures=0,error=NULL,updated_at=now()
       WHERE campaign_date=${date}::date AND id=ANY(${ids}::bigint[]) AND message_id IS NULL`;
    await db`UPDATE campaign_recovery_requests SET state='applied',target_job_ids=${ids}::bigint[],
      result=${replacement?'verified_replacement':'verified_original'},replacement_queue_id=${queueId}::bigint,
      affected_jobs=${ids.length},updated_at=now() WHERE campaign_date=${date}::date`;
    return replacement?'verified_replacement':'verified_original';
  });
}
