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
  FEED_RETRY_DELAY_MS: z.coerce.number().int().min(0).default(300_000),
  MIGRATIONS_FOLDER: z
    .string()
    .default(fileURLToPath(new URL("../../../packages/db/migrations", import.meta.url))),
});

export type Job = "collect" | "replay";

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
