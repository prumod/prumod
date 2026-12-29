import { createTestApplication } from "../../../../apps/web/tests/support/testSupport.js";

const databaseName = process.env.PRUMOD_E2E_DATABASE;
const port = Number(process.env.PRUMOD_E2E_PORT);
const stage = (process.env.PRUMOD_VERIFY_STAGE ?? "test") as
  | "test"
  | "development"
  | "testing"
  | "demo";

if (!databaseName || !Number.isInteger(port) || port <= 0) {
  throw new Error("Run this helper via .agents/skills/verify-prumod/helpers/verify.mjs launch.");
}

const application = await createTestApplication(port, databaseName, stage);
console.log(JSON.stringify({ ready: true, url: `http://127.0.0.1:${port}`, databaseName, stage }));

let closing: Promise<void> | undefined;

async function close() {
  closing ??= application.close().then(() => process.exit(0));
  await closing;
}

process.on("SIGTERM", close);
process.on("SIGINT", close);
