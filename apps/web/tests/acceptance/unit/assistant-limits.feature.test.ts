import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind } from "../scenarios/assistant-limits.js";

describe("In-memory assistant repositories", () => {
  bind(async () => new MemoryAssistantStore());
});
