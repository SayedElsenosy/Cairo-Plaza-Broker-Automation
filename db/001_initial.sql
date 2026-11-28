CREATE TABLE IF NOT EXISTS campaigns (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, campaign_date date NOT NULL UNIQUE, unit_code text NOT NULL, floor text NOT NULL, snapshot_hash text NOT NULL CHECK(snapshot_hash ~ '^[0-9a-f]{64}$'), post text NOT NULL CHECK(length(post)>0), status text NOT NULL DEFAULT 'prepared' CHECK(status IN ('prepared','approved','stale','cancelled')), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS broker_groups (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL CHECK(length(trim(name))>0), provider_group_id text UNIQUE, permission_verified_at timestamptz, enabled boolean NOT NULL DEFAULT false, CHECK(NOT enabled OR (permission_verified_at IS NOT NULL AND provider_group_id IS NOT NULL)), created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS campaign_deliveries (campaign_id bigint NOT NULL REFERENCES campaigns(id), group_id bigint NOT NULL REFERENCES broker_groups(id), status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sent','failed','skipped')), provider_message_id text UNIQUE, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(campaign_id,group_id), CHECK(status<>'sent' OR provider_message_id IS NOT NULL));

CREATE TABLE IF NOT EXISTS campaign_settings (id integer PRIMARY KEY CHECK(id=1), timezone text NOT NULL DEFAULT 'Africa/Cairo' CHECK(timezone='Africa/Cairo'), daily_time time NOT NULL DEFAULT '11:00', generation_enabled boolean NOT NULL DEFAULT false, delivery_enabled boolean NOT NULL DEFAULT false CHECK(delivery_enabled=false));

INSERT INTO campaign_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
