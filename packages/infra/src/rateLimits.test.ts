import { describe, expect, it } from "vitest";
import { rateLimitCaps, rateLimitSettings, rateLimitStageOf } from "./rateLimits";

const stages = ["local", "testing", "demo", "production"] as const;

describe("rateLimitSettings", () => {
  // Two bindings with one namespace id would count each other's requests.
  it("gives every stage and cap its own namespace", () => {
    const ids = stages.flatMap((stage) =>
      rateLimitCaps.map((cap) => rateLimitSettings(stage, cap).namespaceId),
    );

    expect(new Set(ids).size).toBe(stages.length * rateLimitCaps.length);
  });

  it("allows the cap in each minute", () => {
    expect(rateLimitSettings("production", 20).simple).toEqual({ limit: 20, period: 60 });
  });
});

describe("rateLimitStageOf", () => {
  it.each(["testing", "demo", "production"])("keeps the cloud stage %s", (stage) => {
    expect(rateLimitStageOf(stage)).toBe(stage);
  });

  it.each(["dev", "test-abc"])("counts %s as local", (stage) => {
    expect(rateLimitStageOf(stage)).toBe("local");
  });
});
