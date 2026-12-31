import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/recolha-messages.js";

describe("The in-memory recolha and lote repositories, the recolha messages", () => {
  bind(async () => new MemoryLoteStore());
});
