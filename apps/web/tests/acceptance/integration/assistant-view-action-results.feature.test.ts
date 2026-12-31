import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/assistant-view-action-results.js";

describe("The assistant reads the result of its view actions: Drizzle LoteRepository on the disposable database", () => {
  bind(() => DatabaseLoteStore.create());
});
