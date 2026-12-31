import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind } from "../scenarios/cite-an-excerpt.js";

describe("The in-memory ContextItemRepository, citing an excerpt", () => {
  bind(async () => new MemoryAssistantStore());
});
