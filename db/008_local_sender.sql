-- Apply after 001..007. No change to the existing delivery_enabled=false constraint.
BEGIN;
CREATE TABLE IF NOT EXISTS wa_sender_settings (
 id integer PRIMARY KEY CHECK(id=1), auto_enabled boolean NOT NULL DEFAULT false,
 manual_enabled boolean NOT NULL DEFAULT false,
 gap_min integer NOT NULL DEFAULT 10 CHECK(gap_min BETWEEN 1 AND 1440),
 gap_max integer NOT NULL DEFAULT 15 CHECK(gap_max BETWEEN gap_min AND 1440),
 daily_limit integer NOT NULL DEFAULT 50 CHECK(daily_limit BETWEEN 1 AND 500)
);
INSERT INTO wa_sender_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS wa_auth_state (
 category text NOT NULL,id text NOT NULL,value text NOT NULL,
 PRIMARY KEY(category,id)
);
CREATE TABLE IF NOT EXISTS wa_link_state (
 id integer PRIMARY KEY CHECK(id=1),linked boolean NOT NULL DEFAULT false,
 me_label text,qr_data_url text,qr_expires_at timestamptz,detail text,
 updated_at timestamptz NOT NULL DEFAULT now(),heartbeat_at timestamptz,
 next_send_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO wa_link_state(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS whatsapp_group_directory (
 jid text PRIMARY KEY,subject text NOT NULL,participants integer,
 active boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wa_commands (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 kind text NOT NULL CHECK(kind='refresh-groups'),created_at timestamptz NOT NULL DEFAULT now(),
 done_at timestamptz,result text
);
CREATE TABLE IF NOT EXISTS wa_jobs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,group_id bigint NOT NULL REFERENCES broker_groups(id),
 campaign_date date NOT NULL,kind text NOT NULL CHECK(kind IN ('auto','test')),
 jid text NOT NULL CHECK(jid LIKE '%@g.us'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','preparing','sending','retry','sent','uncertain','expired')),
 retry_at timestamptz NOT NULL DEFAULT now(),message_id text,error text,
 attempts integer NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wa_auto_once ON wa_jobs(group_id,campaign_date) WHERE kind='auto';
CREATE UNIQUE INDEX IF NOT EXISTS wa_test_pending ON wa_jobs(group_id) WHERE kind='test' AND status IN ('pending','preparing','sending','retry');
CREATE TABLE IF NOT EXISTS wa_attempts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,job_id bigint NOT NULL REFERENCES wa_jobs(id),
 campaign_date date NOT NULL,status text NOT NULL,
 network_started boolean NOT NULL DEFAULT false,message_id text,
 created_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS wa_due_jobs ON wa_jobs(campaign_date,status,retry_at);
CREATE INDEX IF NOT EXISTS wa_daily_attempts ON wa_attempts(campaign_date) WHERE network_started;
COMMIT;
