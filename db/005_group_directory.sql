CREATE UNIQUE INDEX IF NOT EXISTS broker_groups_name_ci ON broker_groups (lower(btrim(name)));
