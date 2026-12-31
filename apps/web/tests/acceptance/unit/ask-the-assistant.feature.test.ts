import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind } from "../scenarios/ask-the-assistant.js";

describe("In-memory assistant repositories", () => {
  bind(async () => new MemoryAssistantStore());
});
