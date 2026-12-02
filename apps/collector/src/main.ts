import { fileURLToPath } from "node:url";
import { z } from "zod";
import { composeCollector } from "./composition";
import { collectionFailedEvent, runRecolha, SystemClock } from "./modules/recolha/recolha";
import type { Clock } from "./modules/recolha/recolha";

const environment = z.object({
  DATABASE_URL: z.string().min(1),
  FEED_URL: z.url().default("https://files.diariodarepublica.pt/rss/serie2&parte=l.xml"),
  // Five minutes between the feed's attempts (design #154).
  FEED_RETRY_DELAY_MS: z.coerce.number().int().min(0).default(300_000),
  MIGRATIONS_FOLDER: z
    .string()
    .default(fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url))),
});

/**
 * One hourly run: refuse to write against a database that lacks a migration of this checkout
 * (schemaBehind), then collect. Returns the exit code; a failure logs `collection_failed`.
 */
export async function main(
  env: Readonly<Record<string, string | undefined>>,
  io: { log: (line: string) => void; clock: Clock },
): Promise<number> {
  const config = environment.parse(env);

  const collector = composeCollector(
    {
      databaseUrl: config.DATABASE_URL,
      feedUrl: config.FEED_URL,
      feedRetryDelayMs: config.FEED_RETRY_DELAY_MS,
      migrationsFolder: config.MIGRATIONS_FOLDER,
    },
    io.clock,
  );

  try {
    if ((await collector.unappliedMigrations()).length > 0) {
      io.log(collectionFailedEvent("schemaBehind"));

      return 1;
    }

    return await runRecolha(collector.collect, io.log);
  } catch (error) {
    io.log(collectionFailedEvent("unexpected"));
    throw error;
  }
}

if (import.meta.main)
  process.exitCode = await main(process.env, {
    log: (line) => console.log(line),
    clock: new SystemClock(),
  });
