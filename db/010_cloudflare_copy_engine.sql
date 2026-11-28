BEGIN;
ALTER TABLE wa_link_state DROP CONSTRAINT IF EXISTS wa_link_state_copy_engine_check;
ALTER TABLE wa_link_state ADD CONSTRAINT wa_link_state_copy_engine_check CHECK(copy_engine IN ('template','local_ai','cloudflare_ai'));
COMMIT;
