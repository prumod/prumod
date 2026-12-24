import { err, type Result } from "@prumod/shared/model";
import type {
  AssistantOrigin,
  OriginConversationHeader,
  OriginRefusal,
} from "../../../domain/assistantOrigin.js";
import { OriginNotConfigured } from "../../../domain/exceptions/originNotConfigured.exception.js";

export class UnconfiguredAssistantOrigin implements AssistantOrigin {
  async readConversationHeader(): Promise<Result<OriginConversationHeader, OriginRefusal>> {
    return err(new OriginNotConfigured());
  }
}
