ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS payment_plan_id text, ADD COLUMN IF NOT EXISTS summary_hash text CHECK(summary_hash ~ '^[a-f0-9]{64}$');
