-- Planning only: neither this table nor the dashboard can enable delivery.
CREATE TABLE IF NOT EXISTS broker_group_schedule_drafts (
 group_id bigint PRIMARY KEY REFERENCES broker_groups(id) ON DELETE CASCADE,
 daily_time time NOT NULL,
 timezone text NOT NULL DEFAULT 'Africa/Cairo' CHECK(timezone='Africa/Cairo'),
 paused boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
