import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind } from "../scenarios/commentGuards.js";

describe("The comment guards on the in-memory ContextItemRepository", () => {
  bind(async () => new MemoryAssistantStore());
});
