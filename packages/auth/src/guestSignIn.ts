import { createAuthEndpoint, createAuthMiddleware } from "@better-auth/core/api";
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

/** The part of Better Auth's get-session answer that names the session's person. */
const SessionPerson = z.object({ user: z.object({ email: z.string() }) });

/**
 * Signs the request in as one of the guest identities, without Google: local development offers
 * both, a read-only stage only `user`. The endpoint is server-only (never routed over HTTP) and
 * refuses a role outside `roles`; the caller decides access. The person and their session are
 * ordinary Better Auth rows, except that the session stores no IP address and no user agent.
 *
 * With `onlyGuests` (a read-only stage), a session of anyone but those guests, such as one opened
 * with Google before the stage became read-only, reads as no session, both over HTTP and through
 * `auth.api.getSession`.
 */
export function guestSignIn(options: { roles: readonly GuestRole[]; onlyGuests: boolean }) {
  const guestEmails = new Set<string>(options.roles.map((role) => guestIdentities[role].email));

  return {
    id: "guest-sign-in",
    hooks: {
      after: [
        {
          matcher: (ctx) => options.onlyGuests && ctx.path === "/get-session",
          handler: createAuthMiddleware(async (ctx) => {
            const session = SessionPerson.safeParse(ctx.context.returned);

            if (!session.success || !guestEmails.has(session.data.user.email))
              return ctx.json(null);
          }),
        },
      ],
    },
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

          const find = async () => (await internalAdapter.findUserByEmail(identity.email))?.user;

          // Two first sign-ins at once both miss the guest; the e-mail is unique, so the one whose
          // insert loses finds the person the other created.
          const create = async () => {
            try {
              return await internalAdapter.createUser(
                { email: identity.email, name: identity.name, emailVerified: true },
                { method: "guest" },
              );
            } catch (error) {
              const created = await find();

              if (created) return created;

              throw error;
            }
          };

          const user = (await find()) ?? (await create());

          // A guest is not tracked: the IP address and the user agent stay empty.
          const session = await internalAdapter.createSession(user.id, false, {
            ipAddress: null,
            userAgent: null,
          });

          await setSessionCookie(ctx, { session, user });

          return ctx.json({ userId: user.id });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
