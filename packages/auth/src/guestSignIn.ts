import { createAuthEndpoint, createAuthMiddleware } from "@better-auth/core/api";
import type { BetterAuthPlugin } from "better-auth";
import { APIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

export const guestRoles = ["administrator", "user"] as const;

export type GuestRole = (typeof guestRoles)[number];

export const guestIdentities = {
  administrator: { email: "convidado-admin@prumod.invalid", name: "Convidado (administrador)" },
  user: { email: "convidado@prumod.invalid", name: "Convidado" },
} as const satisfies Record<GuestRole, { email: string; name: string }>;

const SessionPerson = z.object({ user: z.object({ email: z.string() }) });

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
