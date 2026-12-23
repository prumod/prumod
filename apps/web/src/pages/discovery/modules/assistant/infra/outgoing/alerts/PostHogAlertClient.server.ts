import type { AlertClient, AssistantAlert } from "../../../domain/assistantAlert.js";

const CAPTURE_URL = "https://eu.i.posthog.com/i/v0/e/";

/** How long an alert may hold the request that sends it, which waits for it. */
const ALERT_TIMEOUT_MS = 3_000;

/** The one distinct id of the server's events, so that no event names a person. */
const SERVER_DISTINCT_ID = "prumod-server";

/** The body PostHog's capture endpoint receives: the project token, the event name, nothing else. */
export function alertEventBody(token: string, alert: AssistantAlert) {
  return {
    api_key: token,
    event: alert,
    distinct_id: SERVER_DISTINCT_ID,
    properties: { $process_person_profile: false },
  };
}

/**
 * Sends alert events to PostHog in the EU (design «Production monitoring»), where the production
 * alerts e-mail the owner. Every alert is also a log line; with no project token (every stage but
 * production) the log line is all it does.
 */
export class PostHogAlertClient implements AlertClient {
  constructor(
    private readonly token: string | undefined,
    private readonly post: (url: string, init: RequestInit) => Promise<Response> = (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(ALERT_TIMEOUT_MS) }),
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
