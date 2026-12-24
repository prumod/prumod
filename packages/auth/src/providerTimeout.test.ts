import type { BetterAuthPlugin } from "better-auth";
import { describe, expect, it } from "vitest";
import { providerTimeout } from "./providerTimeout.js";

type SocialProvider = Parameters<
  NonNullable<BetterAuthPlugin["init"]>
>[0]["socialProviders"][number];

const never = () => new Promise<never>(() => {});

function boundedProvider() {
  const provider: SocialProvider = {
    id: "test",
    name: "Test",
    createAuthorizationURL: async () => new URL("https://example.invalid"),
    accountSubject: () => "subject",
    validateAuthorizationCode: never,
    getUserInfo: never,
    refreshAccessToken: never,
    revokeToken: never,
  };

  const plugin = providerTimeout(5);
  // SAFETY: the plugin only reads socialProviders during initialization in this test.

  const initialized = plugin.init?.({ socialProviders: [provider] } as Parameters<
    NonNullable<BetterAuthPlugin["init"]>
  >[0]);

  return initialized?.context.socialProviders[0];
}

describe("providerTimeout", () => {
  it("bounds provider network hooks", async () => {
    const provider = boundedProvider();
    // SAFETY: the wrapped hook never reads the token because it is intentionally pending.

    const token = {} as Parameters<SocialProvider["getUserInfo"]>[0];

    await expect(provider?.getUserInfo(token)).rejects.toThrow();
    await expect(provider?.refreshAccessToken?.("refresh")).rejects.toThrow();
    await expect(provider?.revokeToken?.("token")).rejects.toThrow();
  });
});
