import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import {
  confirmedChangeSettledAfterFailure,
  actionsThatAConfirmationCounts,
} from "../scenarios/confirmChanges.js";

confirmedChangeSettledAfterFailure([["on the database", () => DatabaseAssistantStore.create()]]);

actionsThatAConfirmationCounts([["on the database", () => DatabaseAssistantStore.create()]]);
