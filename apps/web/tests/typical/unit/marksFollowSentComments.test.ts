import { MemoryAssistantStore } from "../../support/assistantWorld.js";
import { markOfACommentedLote } from "../scenarios/marksFollowSentComments.js";

markOfACommentedLote([["in memory", async () => new MemoryAssistantStore()]]);
