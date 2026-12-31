import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/assistant-view-action-results.js";

describe("The assistant reads the result of its view actions: in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});
