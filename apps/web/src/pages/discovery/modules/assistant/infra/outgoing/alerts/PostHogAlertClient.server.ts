import { describeError, Log } from "@prumod/shared/log";
import type { AlertClient, AssistantAlert } from "../../../domain/assistantAlert.js";

const CAPTURE_URL = "https://eu.i.posthog.com/i/v0/e/";

const ALERT_TIMEOUT_MS = 3_000;

const SERVER_DISTINCT_ID = "prumod-server";

export function alertEventBody(token: string, alert: AssistantAlert) {
  return {
    api_key: token,
    event: alert,
    distinct_id: SERVER_DISTINCT_ID,
    properties: { $process_person_profile: false },
  };
}

export class PostHogAlertClient implements AlertClient {
  constructor(
    private readonly token: string | undefined,
    private readonly post: (url: string, init: RequestInit) => Promise<Response> = (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(ALERT_TIMEOUT_MS) }),
    private readonly log = new Log(),
  ) {}

  async send(alert: AssistantAlert): Promise<void> {
    this.log.warn("assistant_alert", { alert });

    if (this.token === undefined) return;

    try {
      const response = await this.post(CAPTURE_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(alertEventBody(this.token, alert)),
      });

      if (!response.ok) {
        this.log.error("alert_send_failed", { alert, statusCode: response.status });
      }
    } catch (error) {
      this.log.error("alert_send_failed", { alert, ...describeError(error) });
    }
  }
}
