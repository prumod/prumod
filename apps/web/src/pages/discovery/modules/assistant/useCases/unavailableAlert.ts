import type { AlertClient, AssistantAlert } from "../domain/assistantAlert.js";
import type { AssistantUnavailableReason } from "../infra/outgoing/assistantRuntime/assistant.runtime.js";

/** The alert each reason raises (design «Production monitoring»); the daily allocation raises none. */
const ALERT_FOR: Readonly<Record<AssistantUnavailableReason, AssistantAlert | null>> = {
  error: "assistant_model_failed",
  spendLimit: "assistant_spend_limit_reached",
  dailyLimit: null,
};

/** Raises the alert of a model that did not answer; without a reason the model answered. */
export async function sendUnavailableAlert(
  alerts: AlertClient,
  reason: AssistantUnavailableReason | undefined,
): Promise<void> {
  const alert = reason === undefined ? null : ALERT_FOR[reason];

  if (alert !== null) await alerts.send(alert);
}

/** Content-free: the class of the error that stopped the loop, as the runtime logs a provider failure. */
export function logLoopFailure(errorClass: string) {
  console.error(JSON.stringify({ event: "assistant_loop_failed", errorClass }));
}
