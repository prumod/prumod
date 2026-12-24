import type { GuestRole } from "@prumod/auth";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { getSessionCookie } from "better-auth/cookies";
import { getRuntime } from "../../../../../runtime.server.js";

/** What the stage offers to anyone: how to sign in, and what the pages can do. */
export type StageOptionsOutputDto = {
  google: boolean;
  /** The guests who may sign in: both in local development, only `user` on a read-only stage. */
  guestRoles: readonly GuestRole[];
  /** Testing and demo: the server refuses every write, so the pages hide what writes. */
  readOnly: boolean;
  demoAssistant: boolean;
};

export type PageHintsOutputDto = {
  /**
   * Whether the browser sent a session cookie. Nothing verifies it here: it only chooses the
   * placeholder that a page shows until the server says who the visitor is.
   */
  hasSessionCookie: boolean;
  stage: StageOptionsOutputDto;
};

/**
 * What the server knows about a page load without reading the database, so the first HTML already
 * has the layout that the data fills. Public, because the sign-in page reads it before anyone has a session.
 */
export const getPageHints = createServerFn({ method: "GET" }).handler(
  async (): Promise<PageHintsOutputDto> => {
    const { auth, readOnly, demoAssistant } = getRuntime().config;

    return {
      hasSessionCookie: getSessionCookie(getRequest()) !== null,
      stage: {
        google: Boolean(auth.GOOGLE_CLIENT_ID && auth.GOOGLE_CLIENT_SECRET),
        guestRoles: auth.GUEST_ROLES,
        readOnly,
        demoAssistant,
      },
    };
  },
);
