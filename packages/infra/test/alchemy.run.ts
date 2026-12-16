import * as Alchemy from "alchemy";
import * as Cloudflare from "alchemy/Cloudflare";
import * as Effect from "effect/Effect";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { URL, fileURLToPath } from "node:url";

function required(name: string) {
  const value = process.env[name];

  if (!value) throw new Error(name + " is required for the local acceptance Worker.");

  return value;
}

// Test only: serve the compiled application in workerd, not a Node server or Vite dev server.
export default Alchemy.Stack(
  "CairnAcceptance",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    // Start exports shared chunk symbols; workerd entrypoints must expose only handlers.
    const entry = new URL("../../../apps/web/dist/server/worker.js", import.meta.url);
    const entrySource = 'export { default } from "./server.js";\n';

    // Written only when it differs: the suite runs several of these Workers at once, and each one
    // watches this file, so rewriting it, even unchanged, makes every running Worker rebuild and
    // drop the requests it is serving (#425).
    if (!existsSync(entry) || readFileSync(entry, "utf8") !== entrySource) {
      writeFileSync(entry, entrySource);
    }

    // The acceptance tests start a read-only Worker to exercise the read-only stages.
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
        // The acceptance tests start a development Worker only to exercise the guest sign-in.
        APP_ENV: process.env.APP_ENV === "development" ? "development" : "test",
        BETTER_AUTH_SECRET: required("BETTER_AUTH_SECRET"),
        // A read-only Worker, like testing's and demo's, has no Google client and no bootstrap
        // administrator; the application refuses to start read-only with them.
        GOOGLE_CLIENT_ID: readOnly ? "" : required("GOOGLE_CLIENT_ID"),
        GOOGLE_CLIENT_SECRET: readOnly ? "" : required("GOOGLE_CLIENT_SECRET"),
        GOOGLE_TEST_ID_TOKEN_SECRET: readOnly ? "" : required("GOOGLE_TEST_ID_TOKEN_SECRET"),
        BOOTSTRAP_ADMIN_EMAIL: readOnly ? "" : required("BOOTSTRAP_ADMIN_EMAIL"),
        GIT_SHA: required("GIT_SHA"),
        // The application is read-only only on the testing and demo stages, so the read-only
        // Worker names demo's, whose fictional data the acceptance tests also seed.
        DEPLOYMENT_STAGE: readOnly ? "demo" : "test",
        READ_ONLY: readOnly ? "true" : "false",
        POSTHOG_PROJECT_TOKEN: "",
      },
    });

    return { app: worker.url };
  }),
);
