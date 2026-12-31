import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/select-lotes.js";

describe("The in-memory LoteRepository, selecting lotes", () => {
  bind(async () => new MemoryLoteStore());
});
