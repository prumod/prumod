-- The daily backup dumps the whole database (#497), so cairn_backup reads every table and sequence. It
-- still writes nothing. No default privileges: every migration that adds a table grants it explicitly,
-- and apps/collector/tests/typical/grants.test.ts checks the full list. ALL TABLES covers the tables that
-- exist now, including the deploy's journal public.__alchemy_migrations.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO cairn_backup;
--> statement-breakpoint
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO cairn_backup;
--> statement-breakpoint
-- The journal of the test fixtures and of `bun run dev:db`; a deployed database may not have it.
DO $$
BEGIN
  IF to_regclass('drizzle.__drizzle_migrations') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA drizzle TO cairn_backup;
    GRANT SELECT ON ALL TABLES IN SCHEMA drizzle TO cairn_backup;
    GRANT SELECT ON ALL SEQUENCES IN SCHEMA drizzle TO cairn_backup;
  END IF;
END
$$;
