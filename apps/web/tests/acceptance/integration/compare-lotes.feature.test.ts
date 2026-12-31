import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/compare-lotes.js";

describe("The Drizzle LoteRepository, comparing lotes", () => {
  bind(() => DatabaseLoteStore.create());
});
