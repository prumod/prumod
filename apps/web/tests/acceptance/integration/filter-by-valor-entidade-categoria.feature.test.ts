import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/filter-by-valor-entidade-categoria.js";

describe("The Drizzle LoteRepository, filtering by valor, entidade and categoria", () => {
  bind(() => DatabaseLoteStore.create());
});
