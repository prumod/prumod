import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/getComparisonCategoria.js";

describe("GetComparisonUseCase on the in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});
