BEGIN;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS directory_synced_at timestamptz;
ALTER TABLE wa_jobs ADD COLUMN IF NOT EXISTS preflight_failures integer NOT NULL DEFAULT 0;
ALTER TABLE wa_jobs DROP CONSTRAINT IF EXISTS wa_jobs_status_check;
ALTER TABLE wa_jobs ADD CONSTRAINT wa_jobs_status_check CHECK(status IN ('pending','preparing','sending','retry','sent','uncertain','expired','failed'));
UPDATE wa_jobs j SET preflight_failures=GREATEST(j.preflight_failures,
 (SELECT count(*)::int FROM wa_attempts a WHERE a.job_id=j.id AND a.status='preflight_failed'));
UPDATE wa_jobs SET status='failed',error='preflight_retry_limit_reached' WHERE status IN ('pending','retry') AND preflight_failures>=3;
-- Legacy per-group times are not used: the existing single global time remains authoritative.
COMMIT;
