BEGIN;
CREATE TABLE IF NOT EXISTS campaign_queue (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 start_date date NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','activated','needs_review','cancelled')),
 version integer NOT NULL DEFAULT 0 CHECK(version>=0),
 unit_code text,floor text,payment_plan_id text,
 snapshot jsonb,snapshot_hash text,summary_hash text,message_draft jsonb,post text,generated_on date,
 activated_date date,issue text,next_attempt_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status NOT IN ('scheduled','activated') OR (unit_code IS NOT NULL AND floor IS NOT NULL AND payment_plan_id IS NOT NULL AND snapshot IS NOT NULL AND snapshot_hash IS NOT NULL AND summary_hash IS NOT NULL AND message_draft IS NOT NULL AND post IS NOT NULL AND generated_on IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS campaign_queue_due ON campaign_queue(start_date,id) WHERE status='scheduled';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS queue_id bigint REFERENCES campaign_queue(id);
CREATE UNIQUE INDEX IF NOT EXISTS campaign_queue_once ON campaigns(queue_id) WHERE queue_id IS NOT NULL;
COMMIT;
