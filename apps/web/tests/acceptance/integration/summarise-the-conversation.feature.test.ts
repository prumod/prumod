import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind } from "../scenarios/summarise-the-conversation.js";

describe("Drizzle assistant repositories (cairn_web)", () => {
  bind(() => DatabaseAssistantStore.create());
});
