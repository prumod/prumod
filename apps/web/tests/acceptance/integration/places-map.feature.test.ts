import { describe } from "vitest";
import { DatabaseLoteStore } from "../../support/databaseLoteStore.js";
import { bind } from "../scenarios/places-map.js";

describe("The Drizzle LoteRepository, the places of the map", () => {
  bind(() => DatabaseLoteStore.create());
});
