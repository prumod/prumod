import { createDb } from "@prumod/db";
import { Log } from "@prumod/shared/log";
import { loadConfig } from "./config/loadConfig.ts";
import { createHandler } from "./http/createHandler.ts";

// Only the tests' type declaration of the runtime: the app is started with `bun src/server.ts`.
declare const Bun: {
  serve(options: {
    hostname: string;
    port: number;
    development: boolean;
    maxRequestBodySize: number;
    fetch: (request: Request) => Promise<Response>;
  }): void;
};

// The assertion binds the body's digest, so the body is read before it is verified. This cap bounds
// that read: Bun answers a larger request with 413 before the handler runs.
const maxRequestBodyBytes = 64 * 1024;

const config = loadConfig(process.env);

Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  // Production mode: an error that escapes the handler gets Bun's bare 500, not a page with its stack.
  development: false,
  maxRequestBodySize: maxRequestBodyBytes,
  fetch: createHandler(config, {
    now: () => new Date(),
    db: createDb({ DATABASE_URL: config.databaseUrl }),
    log: new Log({ stage: config.stage }),
  }),
});
