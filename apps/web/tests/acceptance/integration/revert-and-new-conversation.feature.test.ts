import { describe } from "vitest";
import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { bind, bindClaims } from "../scenarios/revert-and-new-conversation.js";

describe("Drizzle assistant repositories (cairn_web)", () => {
  bind(() => DatabaseAssistantStore.create());
});

describe("Drizzle assistant repositories (cairn_web): the request claim", () => {
  bindClaims(() => DatabaseAssistantStore.create());
});
