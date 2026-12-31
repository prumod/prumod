import { describe } from "vitest";
import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { bind, bindClaims } from "../scenarios/revert-and-new-conversation.js";

describe("In-memory assistant repositories", () => {
  bind(async () => new MemoryAssistantStore());
});

describe("In-memory assistant repositories: the request claim", () => {
  bindClaims(async () => new MemoryAssistantStore());
});
