import { createServerFn } from "@tanstack/react-start";
import { getRuntime } from "../../../../../runtime.server.js";

export type SignInOptionsOutputDto = { google: boolean; guest: boolean };

/** The ways the sign-in page offers: Google when its client is set, a guest only in local development. */
export const getSignInOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<SignInOptionsOutputDto> => {
    const { auth } = getRuntime().config;

    return {
      google: Boolean(auth.GOOGLE_CLIENT_ID && auth.GOOGLE_CLIENT_SECRET),
      guest: auth.GUEST_SIGN_IN,
    };
  },
);
