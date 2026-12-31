import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind } from "../scenarios/comment-on-lotes-and-places.js";

describe("The Drizzle ContextItemRepository, commenting lotes and places", () => {
  bind(() => DatabaseAssistantStore.create());
});
