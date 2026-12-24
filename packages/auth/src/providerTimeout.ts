import { untilAborted } from "@prumod/shared/deadline";
import type { BetterAuthPlugin } from "better-auth";

type SocialProvider = Parameters<
  NonNullable<BetterAuthPlugin["init"]>
>[0]["socialProviders"][number];

function withTimeout(provider: SocialProvider, ms: number): SocialProvider {
  const { idToken } = provider;

  const bounded: SocialProvider = {
    ...provider,
    validateAuthorizationCode: (data) =>
      untilAborted(provider.validateAuthorizationCode(data), AbortSignal.timeout(ms)),
    getUserInfo: (data) => untilAborted(provider.getUserInfo(data), AbortSignal.timeout(ms)),
  };

  if (provider.refreshAccessToken !== undefined) {
    bounded.refreshAccessToken = (data, context) =>
      untilAborted(provider.refreshAccessToken!(data, context), AbortSignal.timeout(ms));
  }

  if (provider.revokeToken !== undefined) {
    bounded.revokeToken = (token) =>
      untilAborted(provider.revokeToken!(token), AbortSignal.timeout(ms));
  }

  if (idToken === undefined || !("jwks" in idToken)) return bounded;

  return {
    ...bounded,
    idToken: {
      ...idToken,
      jwks: (header, token) =>
        untilAborted(Promise.resolve(idToken.jwks(header, token)), AbortSignal.timeout(ms)),
    },
  };
}

export function providerTimeout(ms: number) {
  return {
    id: "provider-timeout",
    init: (context) => ({
      context: {
        socialProviders: context.socialProviders.map((provider) => withTimeout(provider, ms)),
      },
    }),
  } satisfies BetterAuthPlugin;
}
