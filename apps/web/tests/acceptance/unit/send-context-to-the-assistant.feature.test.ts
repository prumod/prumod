import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind } from "../scenarios/send-context-to-the-assistant.js";

describe("The in-memory stores, sending context to the assistant", () => {
  bind(async () => new MemoryAssistantStore());
});
