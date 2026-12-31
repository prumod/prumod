import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/lotes-within-the-radius.js";

describe("The Drizzle LoteRepository", () => {
  bind(() => DatabaseLoteStore.create());
});
