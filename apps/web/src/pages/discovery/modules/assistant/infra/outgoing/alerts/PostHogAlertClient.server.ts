import type { AlertClient, AssistantAlert } from "../../../domain/assistantAlert.js";

const CAPTURE_URL = "https://eu.i.posthog.com/i/v0/e/";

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
      fetch(url, init),
  ) {}

  async send(alert: AssistantAlert): Promise<void> {
    console.warn(JSON.stringify({ event: "assistant_alert", alert }));

    if (this.token === undefined) return;

    try {
      const response = await this.post(CAPTURE_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(alertEventBody(this.token, alert)),
      });

      if (!response.ok) {
        console.error(
          JSON.stringify({ event: "alert_send_failed", alert, statusCode: response.status }),
        );
      }
    } catch {
      console.error(JSON.stringify({ event: "alert_send_failed", alert }));
    }
  }
}
