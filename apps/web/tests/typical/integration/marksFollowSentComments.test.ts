import { DatabaseAssistantStore } from "../../support/databaseAssistantStore.js";
import { markOfACommentedLote } from "../scenarios/marksFollowSentComments.js";

markOfACommentedLote([["the database", () => DatabaseAssistantStore.create()]]);
