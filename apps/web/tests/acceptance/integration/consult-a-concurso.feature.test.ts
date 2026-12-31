import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/consult-a-concurso.js";

describe("Consult a concurso: Drizzle LoteRepository on the disposable database", () => {
  bind(() => DatabaseLoteStore.create());
});
