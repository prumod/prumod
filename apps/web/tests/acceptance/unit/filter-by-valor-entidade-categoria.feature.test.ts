import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/filter-by-valor-entidade-categoria.js";

describe("The in-memory LoteRepository, filtering by valor, entidade and categoria", () => {
  bind(async () => new MemoryLoteStore());
});
