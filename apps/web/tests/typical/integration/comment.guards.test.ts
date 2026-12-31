import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind } from "../scenarios/commentGuards.js";

describe("The comment guards on the Drizzle ContextItemRepository", () => {
  bind(() => DatabaseAssistantStore.create());
});
