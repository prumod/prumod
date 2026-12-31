import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/consult-a-concurso.js";

describe("Consult a concurso: in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});
