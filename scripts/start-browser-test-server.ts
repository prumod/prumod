import { createTestApplication } from "../apps/web/tests/support/testSupport.js";

const databaseName = process.env.PRUMOD_E2E_DATABASE;
const port = Number(process.env.PRUMOD_E2E_PORT);

if (!databaseName || !Number.isInteger(port) || port <= 0)
  throw new Error("Run the browser tests via playwright.config.ts.");

const interruption = new AbortController();
const starting = createTestApplication(port, databaseName, "test", interruption.signal);
let closing: Promise<void> | undefined;

async function stopApplication() {
  interruption.abort(new Error("The test server was stopped."));

  const application = await starting.catch(() => undefined);

  await application?.close();
  process.exit(0);
}

async function close() {
  closing ??= stopApplication();
  await closing;
}

process.on("SIGTERM", close);

process.on("SIGINT", close);

await starting;
