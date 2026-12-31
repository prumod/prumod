import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/filter-and-sort-lotes.js";

describe("The in-memory LoteRepository, filtering and sorting", () => {
  bind(async () => new MemoryLoteStore());
});
