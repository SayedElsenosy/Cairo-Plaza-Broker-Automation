CREATE TABLE IF NOT EXISTS source_verification (
 id integer PRIMARY KEY CHECK(id=1),
 state text NOT NULL DEFAULT 'idle' CHECK(state IN ('idle','armed','running','passed','failed')),
 checked_at timestamptz,
 stage text CHECK(stage IN ('identity','inventory','offer','complete'))
);
INSERT INTO source_verification(id) VALUES(1) ON CONFLICT DO NOTHING;
