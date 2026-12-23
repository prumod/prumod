import type { GuestRole } from "@prumod/auth";
import { createServerFn } from "@tanstack/react-start";
import { getRuntime } from "../../../../../runtime.server.js";

export type SignInOptionsOutputDto = {
  google: boolean;
  guestRoles: readonly GuestRole[];
  readOnly: boolean;
  demoAssistant: boolean;
};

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
