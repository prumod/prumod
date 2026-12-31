import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind } from "../scenarios/citeGuards.js";

describe("The citation guards on the Drizzle adapters", () => {
  bind(() => DatabaseAssistantStore.create());
});
