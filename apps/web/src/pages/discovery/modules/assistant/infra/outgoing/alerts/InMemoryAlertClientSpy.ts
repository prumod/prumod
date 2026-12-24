import { Spy } from "@prumod/shared/model";
import type { AlertClient, AssistantAlert } from "../../../domain/assistantAlert.js";

export class InMemoryAlertClientSpy extends Spy<AlertClient> implements AlertClient {
  readonly sent: AssistantAlert[] = [];

  async send(alert: AssistantAlert): Promise<void> {
    this.record("send", alert);
    this.sent.push(alert);
  }
}
