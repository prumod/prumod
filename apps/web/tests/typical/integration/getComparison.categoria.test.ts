import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/getComparisonCategoria.js";

describe("GetComparisonUseCase on the Drizzle LoteRepository", () => {
  bind(() => DatabaseLoteStore.create());
});
