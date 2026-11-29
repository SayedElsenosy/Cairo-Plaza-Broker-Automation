-- Explicit one-time rollout. Existing sessions and pacing are preserved.
BEGIN;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS cloud_run_at timestamptz;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS cloud_success_at timestamptz;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS cloud_result text;
ALTER TABLE wa_link_state ADD COLUMN IF NOT EXISTS cloud_mode text;
UPDATE wa_sender_settings SET auto_enabled=false,manual_enabled=false WHERE id=1;
UPDATE wa_link_state SET qr_data_url=NULL,qr_expires_at=NULL WHERE qr_expires_at<=now();
COMMIT;
