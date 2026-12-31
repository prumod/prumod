import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/select-lotes.js";

describe("The Drizzle LoteRepository, selecting lotes", () => {
  bind(() => DatabaseLoteStore.create());
});
