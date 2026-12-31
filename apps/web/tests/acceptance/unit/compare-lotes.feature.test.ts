import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/compare-lotes.js";

describe("The in-memory LoteRepository, comparing lotes", () => {
  bind(async () => new MemoryLoteStore());
});
