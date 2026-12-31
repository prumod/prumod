import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/assistant-guidance.js";

describe("Assistant guidance: in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});
