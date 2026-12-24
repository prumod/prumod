GRANT SELECT ON ALL TABLES IN SCHEMA public TO cairn_backup;
--> statement-breakpoint
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO cairn_backup;
--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('drizzle.__drizzle_migrations') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA drizzle TO cairn_backup;
    GRANT SELECT ON ALL TABLES IN SCHEMA drizzle TO cairn_backup;
    GRANT SELECT ON ALL SEQUENCES IN SCHEMA drizzle TO cairn_backup;
  END IF;
END
$$;
