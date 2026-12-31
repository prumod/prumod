import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind } from "../scenarios/send-context-to-the-assistant.js";

describe("The Drizzle stores, sending context to the assistant", () => {
  bind(() => DatabaseAssistantStore.create());
});
