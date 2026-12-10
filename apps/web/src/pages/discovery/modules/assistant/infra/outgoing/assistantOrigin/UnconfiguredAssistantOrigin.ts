import { err, type Result } from "@prumod/shared/model";
import type {
  AssistantOrigin,
  OriginConversationHeader,
  OriginRefusal,
} from "../../../domain/assistantOrigin.js";
import { OriginNotConfigured } from "../../../domain/exceptions/originNotConfigured.exception.js";

/** The origin of a stage that has none (local development, the test stage): every read is refused as not configured. */
export class UnconfiguredAssistantOrigin implements AssistantOrigin {
  async readConversationHeader(): Promise<Result<OriginConversationHeader, OriginRefusal>> {
    return err(new OriginNotConfigured());
  }
}
