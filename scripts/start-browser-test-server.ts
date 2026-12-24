import { createTestApplication } from "../apps/web/tests/support/testSupport.js";

const databaseName = process.env.PRUMOD_E2E_DATABASE;
const port = Number(process.env.PRUMOD_E2E_PORT);

if (!databaseName || !Number.isInteger(port) || port <= 0)
  throw new Error("Run the browser tests via playwright.config.ts.");

const application = await createTestApplication(port, databaseName);
let closing: Promise<void> | undefined;

async function close() {
  closing ??= application.close().then(() => process.exit(0));
  await closing;
}

process.on("SIGTERM", close);

process.on("SIGINT", close);
