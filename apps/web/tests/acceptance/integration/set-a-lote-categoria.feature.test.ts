import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/set-a-lote-categoria.js";

describe("The Drizzle LoteRepository and LoteCategoriaRepository, setting a lote's categoria", () => {
  bind(() => DatabaseLoteStore.create());
});
