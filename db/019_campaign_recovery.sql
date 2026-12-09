CREATE TABLE IF NOT EXISTS campaign_recovery_requests (
  campaign_date date PRIMARY KEY,
  original_queue_id bigint NOT NULL REFERENCES campaign_queue(id),
  original_snapshot_hash text NOT NULL CHECK (original_snapshot_hash ~ '^[a-f0-9]{64}$'),
  target_job_ids bigint[] NOT NULL CHECK (cardinality(target_job_ids) BETWEEN 1 AND 100),
  state text NOT NULL DEFAULT 'armed' CHECK(state IN ('armed','applied','blocked')),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  result text,
  replacement_queue_id bigint REFERENCES campaign_queue(id),
  affected_jobs integer,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON campaign_recovery_requests TO broker_local_sender;
GRANT INSERT (name,start_date,status,version,unit_code,floor,payment_plan_id,snapshot,
 snapshot_hash,summary_hash,message_draft,post,generated_on,activated_date)
 ON campaign_queue TO broker_local_sender;
GRANT USAGE,SELECT ON SEQUENCE campaign_queue_id_seq TO broker_local_sender;
