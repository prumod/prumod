import { describe, expect, it } from "vitest";
import { enforceRateLimit, type RateLimiters } from "./rateLimit.server.js";

/** Counts exactly, as Cloudflare's binding does within one location. */
function limiterOf(cap: number) {
  const counts = new Map<string, number>();

  return {
    limit: async ({ key }: { key: string }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);

      return { success: count <= cap };
    },
  };
}

const limiters = (): RateLimiters => ({
  RATE_LIMIT_10: limiterOf(10),
  RATE_LIMIT_20: limiterOf(20),
  RATE_LIMIT_60: limiterOf(60),
});

const requestFrom = (ip: string) =>
  new Request("https://prumod.test/", { headers: { "CF-Connecting-IP": ip } });

const accountLimits = (userId: string) =>
  [
    { name: "send-ip", max: 10 },
    { name: "send-account", max: 20, identity: userId },
  ] as const;

/** The status of each request, sent one after the other: 200 when the limits let it through. */
async function statusesOf(attempts: readonly (() => Promise<void>)[]) {
  return attempts.reduce<Promise<number[]>>(async (previous, attempt) => {
    const statuses = await previous;

    const status = await attempt().then(
      () => 200,
      (refusal: Response) => refusal.status,
    );

    return [...statuses, status];
  }, Promise.resolve([]));
}

describe("enforceRateLimit", () => {
  it("refuses the client's request over the cap and says when to try again", async () => {
    const env = limiters();

    const attempt = () => enforceRateLimit(env, requestFrom("192.0.2.1"), [{ name: "a", max: 10 }]);

    expect(await statusesOf(Array.from({ length: 10 }, () => attempt))).toEqual(
      Array.from({ length: 10 }, () => 200),
    );

    const refusal = await attempt().catch((response: Response) => response);

    expect(refusal).toBeInstanceOf(Response);
    expect(refusal).toMatchObject({ status: 429 });
    expect(refusal?.headers.get("Retry-After")).toBe("60");
    expect(refusal?.headers.get("Cache-Control")).toBe("no-store");
  });

  it("counts each client and each limit's name apart", async () => {
    const env = limiters();

    const from = (ip: string, name: string) => () =>
      enforceRateLimit(env, requestFrom(ip), [{ name, max: 10 }]);

    await statusesOf(Array.from({ length: 10 }, () => from("192.0.2.1", "a")));

    expect(
      await statusesOf([from("192.0.2.1", "a"), from("192.0.2.2", "a"), from("192.0.2.1", "b")]),
    ).toEqual([429, 200, 200]);
  });

  it("caps an account that changes its address, without capping another account", async () => {
    const env = limiters();

    const send = (userId: string, ip: string) => () =>
      enforceRateLimit(env, requestFrom(ip), accountLimits(userId));

    const ownRequests = Array.from({ length: 21 }, (_, index) => send("ana", `192.0.2.${index}`));

    expect((await statusesOf(ownRequests)).filter((status) => status === 429)).toHaveLength(1);
    expect(await statusesOf([send("rui", "192.0.2.200")])).toEqual([200]);
  });
});
