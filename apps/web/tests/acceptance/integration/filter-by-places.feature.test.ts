import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/filter-by-places.js";

describe("The Drizzle LoteRepository, filtering by places", () => {
  bind(() => DatabaseLoteStore.create());
});
