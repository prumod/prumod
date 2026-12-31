import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind } from "../scenarios/citeGuards.js";

describe("The citation guards on the in-memory adapters", () => {
  bind(async () => new MemoryAssistantStore());
});
