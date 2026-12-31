import { describe } from "vitest";
import { MemoryLoteStore } from "../../support/discoveryWorld.js";
import { bind } from "../scenarios/places-map.js";

describe("The in-memory LoteRepository, the places of the map", () => {
  bind(async () => new MemoryLoteStore());
});
