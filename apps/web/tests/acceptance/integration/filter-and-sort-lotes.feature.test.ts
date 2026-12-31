import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/filter-and-sort-lotes.js";

describe("The Drizzle LoteRepository, filtering and sorting", () => {
  bind(() => DatabaseLoteStore.create());
});
