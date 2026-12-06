/**
 * A content-free event that the monitoring service turns into an e-mail (design «Production
 * monitoring»): its name is all it carries.
 */
export type AssistantAlert = "assistant_model_failed" | "assistant_spend_limit_reached";

/** Sends alert events. A failure to send is logged and never fails the request that raised it. */
export interface AlertClient {
  send(alert: AssistantAlert): Promise<void>;
}
