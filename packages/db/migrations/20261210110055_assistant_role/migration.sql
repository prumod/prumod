-- The assistant program connects with its own role and reads only the columns its first read-only
-- path checks: the browser session and the person it belongs to, the person's approved access to
-- the company, and the ownership of the conversation. Created here, by SQL, without a login, for
-- the reason given in 20261202170543_database_roles. No write, no default privileges, and no
-- table-wide SELECT: a column outside the lists below is refused. Every migration that adds a table
-- grants it explicitly, and apps/collector/tests/typical/grants.test.ts checks the full list.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cairn_assistant') THEN
    CREATE ROLE cairn_assistant NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
-- NOINHERIT is set on every run, not only on create: a role that already exists would otherwise take the
-- privileges of any role it was made a member of. NOLOGIN is set only on create: this runs in every database
-- that is migrated, and the role is cluster-wide, so a login change here would flip it for the whole cluster.
ALTER ROLE cairn_assistant NOINHERIT;
--> statement-breakpoint
GRANT SELECT ("id", "expiresAt", "userId") ON "session" TO cairn_assistant;
--> statement-breakpoint
GRANT SELECT ("id") ON "user" TO cairn_assistant;
--> statement-breakpoint
GRANT SELECT ("user_id", "company_id", "status") ON "user_access" TO cairn_assistant;
--> statement-breakpoint
GRANT SELECT ("id", "company_id", "owner_user_id", "created_at", "updated_at") ON "conversation" TO cairn_assistant;
