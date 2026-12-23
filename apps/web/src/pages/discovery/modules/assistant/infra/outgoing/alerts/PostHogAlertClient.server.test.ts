import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { PostHogAlertClient } from "./PostHogAlertClient.server.js";

// Design «A person's privacy»: each alert event builder sends only its allowed keys.

/** The only keys an alert's body may hold: anything else fails the parse. */
const PostedBody = z.strictObject({
  api_key: z.string(),
  event: z.string(),
  distinct_id: z.string(),
  properties: z.strictObject({ $process_person_profile: z.boolean() }),
});

function recordingPost() {
  const posted: { url: string; body: z.infer<typeof PostedBody> }[] = [];

  const post = async (url: string, init: RequestInit) => {
    posted.push({ url, body: PostedBody.parse(JSON.parse(String(init.body))) });

    return new Response("{}", { status: 200 });
  };

  return { posted, post };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("an assistant alert", () => {
  it.each(["assistant_model_failed", "assistant_spend_limit_reached"] as const)(
    "sends %s to PostHog in the EU with the event's name and no content",
    async (alert) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const { posted, post } = recordingPost();

      await new PostHogAlertClient("phc_test", post).send(alert);

      // communication verification
      expect(posted).toEqual([
        {
          url: "https://eu.i.posthog.com/i/v0/e/",
          body: {
            api_key: "phc_test",
            event: alert,
            distinct_id: "prumod-server",
            properties: { $process_person_profile: false },
          },
        },
      ]);
    },
  );

  it("is only a log line without a project token", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { posted, post } = recordingPost();

    await new PostHogAlertClient(undefined, post).send("assistant_spend_limit_reached");

    // communication verification
    expect(posted).toEqual([]);
    expect(warned.mock.calls).toEqual([
      [JSON.stringify({ event: "assistant_alert", alert: "assistant_spend_limit_reached" })],
    ]);
  });

  it("never fails the request when PostHog cannot be reached", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const failed = vi.spyOn(console, "error").mockImplementation(() => {});

    const client = new PostHogAlertClient("phc_test", async () => {
      throw new TypeError("fetch failed");
    });

    // result verification
    await expect(client.send("assistant_model_failed")).resolves.toBeUndefined();
    expect(failed.mock.calls).toEqual([
      [
        JSON.stringify({
          event: "alert_send_failed",
          alert: "assistant_model_failed",
          errorClass: "TypeError",
        }),
      ],
    ]);
  });
});
