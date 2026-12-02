-- Each program connects with its own role, so a leaked credential reaches only what that program
-- needs (design «Data model», Database roles). The roles are created here, by SQL, without a
-- login: a role that the Neon API creates is a member of neon_superuser and can read and write
-- all data, so these grants would not limit it. Each environment gives a role its login and
-- password outside the migrations. No default privileges: every migration that adds a table
-- grants it explicitly, and apps/collector/tests/typical/grants.test.ts checks the full list.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cairn_web') THEN
    CREATE ROLE cairn_web NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cairn_collector') THEN
    CREATE ROLE cairn_collector NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cairn_backup') THEN
    CREATE ROLE cairn_backup NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
-- The web app: reads the public collection; reads and writes company, person-private and auth data.
GRANT SELECT ON "entidade_adjudicante", "entidade_designacao", "concurso", "anuncio", "lote", "recolha", "recolha_item" TO cairn_web;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "company", "company_alvara", "user_access", "user", "session", "account", "verification" TO cairn_web;
--> statement-breakpoint
-- The collector: reads and writes the public collection and its own tables, never deletes, and
-- reads the migration journal for its schemaBehind check. Nothing of the company or of a person.
GRANT SELECT, INSERT, UPDATE ON "entidade_adjudicante", "entidade_designacao", "concurso", "anuncio", "lote", "recolha", "recolha_item", "feed_cursor", "cpv_table_state" TO cairn_collector;
--> statement-breakpoint
-- The deploy (Alchemy's Neon.Project) journals in public.__alchemy_migrations; the test fixtures
-- and `bun run dev:db` (drizzle) in drizzle.__drizzle_migrations. Each runner creates its journal
-- before it applies a migration, so this grants whichever exists.
DO $$
BEGIN
  IF to_regclass('public.__alchemy_migrations') IS NOT NULL THEN
    GRANT SELECT ON public.__alchemy_migrations TO cairn_collector;
  END IF;
  IF to_regclass('drizzle.__drizzle_migrations') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA drizzle TO cairn_collector;
    GRANT SELECT ON drizzle.__drizzle_migrations TO cairn_collector;
  END IF;
END
$$;
--> statement-breakpoint
-- The daily backup: reads the seven public collection tables.
GRANT SELECT ON "entidade_adjudicante", "entidade_designacao", "concurso", "anuncio", "lote", "recolha", "recolha_item" TO cairn_backup;
