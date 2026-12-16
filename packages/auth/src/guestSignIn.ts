import { createAuthEndpoint } from "@better-auth/core/api";
import type { BetterAuthPlugin } from "better-auth";
import { APIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

export const guestRoles = ["administrator", "user"] as const;

export type GuestRole = (typeof guestRoles)[number];

// Two fixed people on the reserved `.invalid` domain (RFC 2606), so no real Google account matches.
export const guestIdentities = {
  administrator: { email: "convidado-admin@prumod.invalid", name: "Convidado (administrador)" },
  user: { email: "convidado@prumod.invalid", name: "Convidado" },
} as const satisfies Record<GuestRole, { email: string; name: string }>;

/**
 * Signs the request in as one of the guest identities, without Google: local development offers
 * both, a read-only stage only `user`. The endpoint is server-only (never routed over HTTP) and
 * refuses a role outside `roles`; the caller decides access. The person and their session are
 * ordinary Better Auth rows.
 */
export function guestSignIn(options: { roles: readonly GuestRole[] }) {
  return {
    id: "guest-sign-in",
    endpoints: {
      signInGuest: createAuthEndpoint(
        "/sign-in/guest",
        {
          method: "POST",
          body: z.object({ role: z.enum(guestRoles) }),
          metadata: { SERVER_ONLY: true },
        },
        async (ctx) => {
          if (!options.roles.includes(ctx.body.role)) throw new APIError("NOT_FOUND");

          const identity = guestIdentities[ctx.body.role];
          const { internalAdapter } = ctx.context;
          const found = await internalAdapter.findUserByEmail(identity.email);

          const user =
            found?.user ??
            (await internalAdapter.createUser(
              { email: identity.email, name: identity.name, emailVerified: true },
              { method: "guest" },
            ));

          const session = await internalAdapter.createSession(user.id);

          await setSessionCookie(ctx, { session, user });

          return ctx.json({ userId: user.id });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
