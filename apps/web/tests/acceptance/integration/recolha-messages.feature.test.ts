import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/recolha-messages.js";

describe("The Drizzle recolha and lote repositories, the recolha messages", () => {
  bind(() => DatabaseLoteStore.create());
});
