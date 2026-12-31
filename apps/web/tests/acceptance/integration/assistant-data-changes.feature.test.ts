import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind } from "../scenarios/assistant-data-changes.js";

describe("Drizzle assistant repositories (cairn_web)", () => {
  bind(() => DatabaseAssistantStore.create());
});
