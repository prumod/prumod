import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind } from "../scenarios/comment-on-lotes-and-places.js";

describe("The in-memory ContextItemRepository, commenting lotes and places", () => {
  bind(async () => new MemoryAssistantStore());
});
