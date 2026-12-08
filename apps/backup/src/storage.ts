import type pg from "pg";

/**
 * The size above which the backup run fails (design «Backup»). Neon Free holds 0.5 GB, so a database
 * over 400 MB is the alert that writes may soon fail; the owner decides what to do.
 */
export const storageLimitBytes = 400 * 1024 * 1024;

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

/** Fails when the database the client is connected to is larger than `limitBytes`. */
export async function assertWithinStorageLimit(client: pg.Client, limitBytes: number) {
  const { rows } = await client.query<{ bytes: string }>(
    "SELECT pg_database_size(current_database())::text AS bytes",
  );

  const bytes = Number(rows[0]?.bytes);

  if (!Number.isFinite(bytes)) throw new Error("pg_database_size returned no size.");

  if (bytes > limitBytes)
    throw new Error(
      `The database uses ${megabytes(bytes)} MB, above the ${megabytes(limitBytes)} MB limit of the backup.`,
    );
}
