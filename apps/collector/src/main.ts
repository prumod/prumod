import { fileURLToPath } from "node:url";
import { z } from "zod";
import { composeCollector } from "./compositionRoot";
import {
  collectionFailedEvent,
  runRecolha,
  runReplay,
  SystemClock,
} from "./modules/recolha/recolha";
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

/** What the job does: the hourly run, or the replay of the «por ler» items (`bun run replay`). */
export type Job = "collect" | "replay";

/**
 * One hourly run: refuse to write against a database that lacks a migration of this checkout
 * (schemaBehind), then collect. Returns the exit code; a failure logs `collection_failed`. It never
 * throws: the job's log is public, and an error's message can quote the environment, anúncio
 * content or SQL parameters, so a failure it does not expect logs only its class and SQLSTATE.
 */
export async function main(
  env: Readonly<Record<string, string | undefined>>,
  io: { log: (line: string) => void; clock: Clock },
  job: Job = "collect",
): Promise<number> {
  try {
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

    if ((await collector.unappliedMigrations()).length > 0) {
      io.log(collectionFailedEvent("schemaBehind"));

      return 1;
    }

    return job === "replay"
      ? await runReplay(collector.replay, io.log)
      : await runRecolha(collector.collect, io.log);
  } catch (error) {
    io.log(collectionFailedEvent("unexpected", error instanceof Error ? error : null));

    return 1;
  }
}

if (import.meta.main) {
  const log = (line: string) => console.log(line);

  // Bun would print an error that escapes main, with its message, to the public log.
  for (const event of ["uncaughtException", "unhandledRejection"] as const)
    process.on(event, (error) => {
      log(collectionFailedEvent("unexpected", error instanceof Error ? error : null));
      process.exit(1);
    });

  const [, , job = "collect", ...unexpected] = process.argv;

  if ((job !== "collect" && job !== "replay") || unexpected.length > 0) {
    log(collectionFailedEvent("unexpected"));
    process.exit(1);
  }

  process.exitCode = await main(process.env, { log, clock: new SystemClock() }, job);
}
