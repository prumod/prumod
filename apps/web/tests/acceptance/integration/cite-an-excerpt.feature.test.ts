import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind } from "../scenarios/cite-an-excerpt.js";

describe("The Drizzle ContextItemRepository, citing an excerpt", () => {
  bind(() => DatabaseAssistantStore.create());
});
