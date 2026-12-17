import type { GuestRole } from "@prumod/auth";
import { createServerFn } from "@tanstack/react-start";
import { getRuntime } from "../../../../../runtime.server.js";

export type SignInOptionsOutputDto = {
  google: boolean;
  /** The guests who may sign in: both in local development, only `user` on a read-only stage. */
  guestRoles: readonly GuestRole[];
  /** Testing and demo: the server refuses every write, so the pages hide what writes. */
  readOnly: boolean;
  demoAssistant: boolean;
};

/**
 * What the stage offers: Google when its client is set, the guests it lets in, and whether it is
 * read-only. Public, because the sign-in page reads it before anyone has a session.
 */
export const getSignInOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<SignInOptionsOutputDto> => {
    const { auth, readOnly, demoAssistant } = getRuntime().config;

    return {
      google: Boolean(auth.GOOGLE_CLIENT_ID && auth.GOOGLE_CLIENT_SECRET),
      guestRoles: auth.GUEST_ROLES,
      readOnly,
      demoAssistant,
    };
  },
);
