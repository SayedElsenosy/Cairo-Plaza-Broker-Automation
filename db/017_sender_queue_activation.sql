BEGIN;
-- The cloud sender activates existing reviewed entries. It cannot create queue drafts.
GRANT INSERT(campaign_date,unit_code,floor,snapshot_hash,post,payment_plan_id,summary_hash,queue_id,queue_version),
 UPDATE(unit_code,floor,snapshot_hash,post,payment_plan_id,summary_hash,queue_id,queue_version,status,updated_at)
 ON campaigns TO broker_local_sender;
GRANT USAGE,SELECT ON SEQUENCE campaigns_id_seq TO broker_local_sender;
GRANT UPDATE(status,activated_date,issue,version,updated_at,next_attempt_at) ON campaign_queue TO broker_local_sender;
COMMIT;
