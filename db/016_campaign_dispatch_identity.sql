BEGIN;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS queue_version integer;
ALTER TABLE wa_jobs ADD COLUMN IF NOT EXISTS campaign_queue_id bigint REFERENCES campaign_queue(id);
ALTER TABLE wa_jobs ADD COLUMN IF NOT EXISTS campaign_version integer;
ALTER TABLE wa_jobs ADD COLUMN IF NOT EXISTS campaign_post text;
ALTER TABLE wa_jobs ADD COLUMN IF NOT EXISTS campaign_unit_code text;
ALTER TABLE wa_jobs ADD COLUMN IF NOT EXISTS campaign_snapshot_hash text;
ALTER TABLE wa_jobs ADD COLUMN IF NOT EXISTS campaign_summary_hash text;
-- Preserve historical network attempts before any daily campaign is repaired.
UPDATE wa_jobs j SET campaign_queue_id=c.queue_id,campaign_version=c.queue_version,
 campaign_post=c.post,campaign_unit_code=c.unit_code,campaign_snapshot_hash=c.snapshot_hash,campaign_summary_hash=c.summary_hash
FROM campaigns c WHERE j.campaign_date=c.campaign_date AND j.kind='auto' AND j.campaign_post IS NULL
 AND (j.status IN ('sent','sending','uncertain') OR EXISTS(SELECT 1 FROM wa_attempts a WHERE a.job_id=j.id AND a.network_started));
COMMIT;
