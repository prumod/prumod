import { z } from "zod";

type ConfigEnvironment = Partial<
  Pick<
    NodeJS.ProcessEnv,
    | "APP_ORIGIN"
    | "APP_ENV"
    | "BETTER_AUTH_SECRET"
    | "BOOTSTRAP_ADMIN_EMAIL"
    | "DATABASE_URL"
    | "GIT_SHA"
    | "GOOGLE_CLIENT_ID"
    | "GOOGLE_CLIENT_SECRET"
    | "GOOGLE_TEST_ID_TOKEN_SECRET"
    | "PORT"
  >
>;

/** Text that must be present. Blank text counts as missing. */
const required = (name: string) => {
  const message = `${name} is required.`;

  return z.string({ error: message }).trim().min(1, { error: message });
};

/** The scheme of a URL, like "https:", or "" when the text is not a URL. Refinements can run on invalid text. */
const schemeOf = (origin: string) => (URL.canParse(origin) ? new URL(origin).protocol : "");

/** Text that may be absent. Blank text counts as absent. */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Whether a guest may sign in without Google: only in local development (the Alchemy `dev` stage
 * sets APP_ENV=development; testing and production set production) and only on a loopback origin,
 * so a cloud stage misconfigured as development still refuses it.
 */
export function guestSignInAllowed(appEnvironment: string, origin: string) {
  return appEnvironment === "development" && loopbackHosts.has(new URL(origin).hostname);
}

const originMessage = "APP_ORIGIN must be a valid HTTP or HTTPS URL.";
const portMessage = "PORT must be between 1 and 65535.";

const configSchema = z
  .object({
    APP_ORIGIN: z
      .string({ error: originMessage })
      .trim()
      .pipe(z.url({ error: originMessage }))
      .refine((origin) => ["http:", "https:"].includes(schemeOf(origin)), {
        error: "APP_ORIGIN must be HTTP or HTTPS.",
      }),
    APP_ENV: required("APP_ENV").pipe(
      z.enum(["development", "test", "production"], {
        error: "APP_ENV must be development, test, or production.",
      }),
    ),
    BETTER_AUTH_SECRET: required("BETTER_AUTH_SECRET").min(32, {
      error: "BETTER_AUTH_SECRET must contain at least 32 characters.",
    }),
    PORT: z.coerce
      .number({ error: portMessage })
      .int({ error: portMessage })
      .min(1, { error: portMessage })
      .max(65535, { error: portMessage })
      .default(3000),
    DATABASE_URL: required("DATABASE_URL"),
    // Required outside local development; see the refinement below.
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GOOGLE_TEST_ID_TOKEN_SECRET: optional,
    // Required outside local development, where the guest administrator stands in for it.
    BOOTSTRAP_ADMIN_EMAIL: optional,
    GIT_SHA: z.string().optional(),
  })
  .refine((config) => config.APP_ENV !== "production" || schemeOf(config.APP_ORIGIN) === "https:", {
    error: "Production APP_ORIGIN must use HTTPS.",
  })
  .refine((config) => config.APP_ENV === "development" || config.GOOGLE_CLIENT_ID, {
    error: "GOOGLE_CLIENT_ID is required.",
  })
  .refine((config) => config.APP_ENV === "development" || config.GOOGLE_CLIENT_SECRET, {
    error: "GOOGLE_CLIENT_SECRET is required.",
  })
  .refine((config) => config.APP_ENV === "development" || config.BOOTSTRAP_ADMIN_EMAIL, {
    error: "BOOTSTRAP_ADMIN_EMAIL is required.",
  });

export function readConfig(env: ConfigEnvironment = process.env) {
  const parsed = configSchema.safeParse(env);

  if (!parsed.success) {
    const [first] = parsed.error.issues;

    throw new Error(first?.message);
  }

  const config = parsed.data;
  const origin = new URL(config.APP_ORIGIN).origin;

  return {
    appEnvironment: config.APP_ENV,
    databaseURL: config.DATABASE_URL,
    origin,
    auth: {
      APP_ORIGIN: origin,
      APP_ENV: config.APP_ENV,
      BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET,
      GOOGLE_CLIENT_ID: config.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: config.GOOGLE_CLIENT_SECRET,
      GOOGLE_TEST_ID_TOKEN_SECRET: config.GOOGLE_TEST_ID_TOKEN_SECRET,
      GUEST_SIGN_IN: guestSignInAllowed(config.APP_ENV, origin),
    },
    bootstrapAdministratorEmail: config.BOOTSTRAP_ADMIN_EMAIL?.toLowerCase(),
    revision: config.GIT_SHA ?? "local",
    port: config.PORT,
  };
}
