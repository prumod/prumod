export type AssistantAlert =
  | "assistant_model_failed"
  | "assistant_spend_limit_reached"
  | "server_request_failed";

export interface AlertClient {
  send(alert: AssistantAlert): Promise<void>;
}
