import { Spy } from "@prumod/shared/model";
import type { AlertClient, AssistantAlert } from "../../../domain/assistantAlert.js";

/** Keeps the alerts a request sent, in order, in place of the monitoring service. */
export class InMemoryAlertClientSpy extends Spy<AlertClient> implements AlertClient {
  readonly sent: AssistantAlert[] = [];

  async send(alert: AssistantAlert): Promise<void> {
    this.record("send", alert);
    this.sent.push(alert);
  }
}
