import type { AlertClient, AssistantAlert } from "../domain/assistantAlert.js";
import type { AssistantUnavailableReason } from "../infra/outgoing/assistantRuntime/assistant.runtime.js";

const ALERT_FOR: Readonly<Record<AssistantUnavailableReason, AssistantAlert | null>> = {
  error: "assistant_model_failed",
  spendLimit: "assistant_spend_limit_reached",
  dailyLimit: null,
};

function alertForUnavailableReason(
  reason: AssistantUnavailableReason | undefined,
): AssistantAlert | null {
  return reason === undefined ? null : ALERT_FOR[reason];
}

export async function sendUnavailableAlert(
  alerts: AlertClient,
  reason: AssistantUnavailableReason | undefined,
): Promise<void> {
  const alert = alertForUnavailableReason(reason);

  if (alert !== null) await alerts.send(alert);
}
