import { createDb } from "@prumod/db";
import { Log } from "@prumod/shared/log";
import { loadConfig } from "./config/loadConfig.ts";
import { createHandler } from "./http/createHandler.ts";

declare const Bun: {
  serve(options: {
    hostname: string;
    port: number;
    development: boolean;
    maxRequestBodySize: number;
    fetch: (request: Request) => Promise<Response>;
  }): void;
};

const maxRequestBodyBytes = 64 * 1024;

const config = loadConfig(process.env);

Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  development: false,
  maxRequestBodySize: maxRequestBodyBytes,
  fetch: createHandler(config, {
    now: () => new Date(),
    db: createDb({ DATABASE_URL: config.databaseUrl }),
    log: new Log({ stage: config.stage }),
  }),
});
