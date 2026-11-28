-- Report actual local-model generation without exposing settings or prompts.
BEGIN;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS copy_engine text NOT NULL DEFAULT 'template' CHECK(copy_engine IN ('template','local_ai'));
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS copy_detail text NOT NULL DEFAULT 'not_configured';
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS copy_checked_at timestamptz;
COMMIT;
