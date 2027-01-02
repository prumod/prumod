import * as Alchemy from "alchemy";
import * as Cloudflare from "alchemy/Cloudflare";
import * as Effect from "effect/Effect";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { URL, fileURLToPath } from "node:url";
import { rateLimitBindings } from "../src/rateLimitBindings";

function required(name: string) {
  const value = process.env[name];

  if (!value) throw new Error(name + " is required for the local acceptance Worker.");

  return value;
}

export default Alchemy.Stack(
  "CairnAcceptance",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const entry = new URL("../../../apps/web/dist/server/worker.js", import.meta.url);

    const entrySource = [
      'import handler from "./server.js";',
      'import { wrapWorkerFetch } from "../../src/shared/api/securityHeaders.ts";',
      "",
      "export default {",
      "  fetch(request) {",
      "    // PROTOTYPE: Tailscale Serve ends TLS and forwards plain HTTP.",
      "    const url = new URL(request.url);",
      "    if (url.hostname.endsWith('.ts.net')) url.protocol = 'https:';",
      "    return wrapWorkerFetch(handler, new Request(url, request));",
      "  },",
      "};",
      "",
    ].join("\n");

    if (!existsSync(entry) || readFileSync(entry, "utf8") !== entrySource) {
      writeFileSync(entry, entrySource);
    }

    const readOnly = process.env.READ_ONLY === "true";

    const worker = yield* Cloudflare.Worker("app", {
      main: fileURLToPath(entry),
      assets: {
        directory: fileURLToPath(new URL("../../../apps/web/dist/client", import.meta.url)),
      },
      compatibility: { date: "2026-10-09", flags: [] },
      dev: { port: Number(required("PORT")) },
      env: {
        DATABASE_URL: required("DATABASE_URL"),
        APP_ORIGIN: required("APP_ORIGIN"),
        APP_ENV: process.env.APP_ENV === "development" ? "development" : "test",
        BETTER_AUTH_SECRET: required("BETTER_AUTH_SECRET"),
        GOOGLE_CLIENT_ID: readOnly ? "" : required("GOOGLE_CLIENT_ID"),
        GOOGLE_CLIENT_SECRET: readOnly ? "" : required("GOOGLE_CLIENT_SECRET"),
        GOOGLE_TEST_ID_TOKEN_SECRET: readOnly ? "" : required("GOOGLE_TEST_ID_TOKEN_SECRET"),
        BOOTSTRAP_ADMIN_EMAIL: readOnly ? "" : required("BOOTSTRAP_ADMIN_EMAIL"),
        GIT_SHA: required("GIT_SHA"),
        DEPLOYMENT_STAGE: required("DEPLOYMENT_STAGE"),
        READ_ONLY: readOnly ? "true" : "false",
        POSTHOG_PROJECT_TOKEN: "",
        ...rateLimitBindings("local"),
      },
    });

    return { app: worker.url };
  }),
);
