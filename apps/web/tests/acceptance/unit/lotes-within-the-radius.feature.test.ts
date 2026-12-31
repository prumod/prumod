import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/lotes-within-the-radius.js";

describe("The in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});
