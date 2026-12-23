import { untilAborted } from "@prumod/shared/deadline";
import type { BetterAuthPlugin } from "better-auth";

type SocialProvider = Parameters<
  NonNullable<BetterAuthPlugin["init"]>
>[0]["socialProviders"][number];

/**
 * The provider with its calls ended after `ms`: the exchange of the sign-in code, and the read of
 * the keys that check an ID token. Neither is tried again: a code works once.
 */
function withTimeout(provider: SocialProvider, ms: number): SocialProvider {
  const { idToken } = provider;

  const bounded: SocialProvider = {
    ...provider,
    validateAuthorizationCode: (data) =>
      untilAborted(provider.validateAuthorizationCode(data), AbortSignal.timeout(ms)),
  };

  // A provider with its own `verify` reads no keys; Google, the only one in use, reads them.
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

/**
 * Bounds Better Auth's own requests to the social providers, which have no timeout and no option
 * for one. A sign-in that times out ends as one the provider refused.
 */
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
