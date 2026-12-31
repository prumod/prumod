import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/filter-by-places.js";

describe("The in-memory LoteRepository, filtering by places", () => {
  bind(async () => new MemoryLoteStore());
});
