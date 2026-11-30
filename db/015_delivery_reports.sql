BEGIN;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS cloud_error text;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS last_socket_code integer;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS last_connected_at timestamptz;
CREATE TABLE IF NOT EXISTS wa_worker_runs(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 mode text NOT NULL,result text NOT NULL DEFAULT 'running',error text,
 github_run_id text,started_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS wa_worker_runs_started ON wa_worker_runs(started_at DESC);
GRANT SELECT,INSERT,UPDATE ON wa_worker_runs TO broker_local_sender;
GRANT USAGE,SELECT ON SEQUENCE wa_worker_runs_id_seq TO broker_local_sender;
GRANT SELECT ON wa_worker_runs TO broker_runtime;
COMMIT;
