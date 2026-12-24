import { createAuthMiddleware } from "@better-auth/core/api";
import type { BetterAuthPlugin } from "better-auth";

/**
 * Makes a sign-out that could not delete the session fail. Better Auth's own endpoint logs that
 * failure, clears the cookie and answers 200, which leaves a live session the person believes is
 * over. This deletes the session first: an error stops the request with a 500 and keeps the cookie,
 * so the person is still signed in and can try again.
 */
export function reliableSignOut() {
  return {
    id: "reliable-sign-out",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/sign-out",
          handler: createAuthMiddleware(async (ctx) => {
            const { authCookies, internalAdapter, secret } = ctx.context;
            const token = await ctx.getSignedCookie(authCookies.sessionToken.name, secret);

            if (token) await internalAdapter.deleteSession(token);
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}
