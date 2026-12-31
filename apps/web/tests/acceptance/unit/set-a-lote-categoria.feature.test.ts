import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/set-a-lote-categoria.js";

describe("The in-memory LoteRepository and LoteCategoriaRepository, setting a lote's categoria", () => {
  bind(async () => new MemoryLoteStore());
});
