BEGIN;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS connection_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS control_generation bigint NOT NULL DEFAULT 0;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS session_ready boolean NOT NULL DEFAULT false;
UPDATE wa_link_state SET session_ready=true WHERE control_generation=0
 AND EXISTS(SELECT 1 FROM wa_auth_state WHERE category='session');
ALTER TABLE wa_commands DROP CONSTRAINT IF EXISTS wa_commands_kind_check;
ALTER TABLE wa_commands ADD CONSTRAINT wa_commands_kind_check CHECK(kind IN ('refresh-groups','disconnect','link'));
ALTER TABLE wa_commands ADD COLUMN IF NOT EXISTS generation bigint;
ALTER TABLE wa_commands ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE wa_commands ADD COLUMN IF NOT EXISTS retry_at timestamptz NOT NULL DEFAULT now();
COMMIT;
