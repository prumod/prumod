import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/assistant-changes-the-view.js";

describe("The assistant changes the view: in-memory LoteRepository", () => {
  bind(async () => new MemoryLoteStore());
});
