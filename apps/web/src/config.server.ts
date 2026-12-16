import type { GuestRole } from "@prumod/auth";
import { z } from "zod";

type ConfigEnvironment = Partial<
  Pick<
    NodeJS.ProcessEnv,
    | "APP_ORIGIN"
    | "APP_ENV"
    | "BETTER_AUTH_SECRET"
    | "BOOTSTRAP_ADMIN_EMAIL"
    | "DATABASE_URL"
    | "DEPLOYMENT_STAGE"
    | "GIT_SHA"
    | "GOOGLE_CLIENT_ID"
    | "GOOGLE_CLIENT_SECRET"
    | "GOOGLE_TEST_ID_TOKEN_SECRET"
    | "PORT"
    | "READ_ONLY"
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
 * The guests who may sign in without Google. A read-only stage (testing and demo; see
 * packages/infra/src/deployment.ts) has one, the read-only guest: an approved person who is not the
 * administrator. Local development has both, the administrator and the approved person, only when
 * APP_ENV=development (the Alchemy `dev` stage; the cloud stages set production) and the origin is
 * loopback, so a cloud stage misconfigured as development still refuses them. Anywhere else, none.
 */
export function guestRolesOf(
  appEnvironment: string,
  origin: string,
  readOnly: boolean,
): readonly GuestRole[] {
  if (readOnly) return ["user"];

  if (appEnvironment === "development" && loopbackHosts.has(new URL(origin).hostname))
    return ["administrator", "user"];

  return [];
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
    // Required outside local development and read-only stages; see the refinements below.
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GOOGLE_TEST_ID_TOKEN_SECRET: optional,
    // Required outside local development, where the guest administrator stands in for it, and
    // read-only stages, which have no administrator.
    BOOTSTRAP_ADMIN_EMAIL: optional,
    GIT_SHA: z.string().optional(),
    DEPLOYMENT_STAGE: optional,
    // Set by packages/infra/alchemy.run.ts from the stage name: "true" on testing and demo, and only
    // there (see the refinement below).
    READ_ONLY: z
      .enum(["true", "false"], { error: "READ_ONLY must be true or false." })
      .optional()
      .transform((value) => value === "true"),
  })
  .refine((config) => config.APP_ENV !== "production" || schemeOf(config.APP_ORIGIN) === "https:", {
    error: "Production APP_ORIGIN must use HTTPS.",
  })
  // Read-only exactly on testing and demo: the deploy decides READ_ONLY from the stage name, and
  // this refuses the Worker should anything ever set it elsewhere (production, or no stage at all),
  // where it would let a guest in without Google, or leave it unset on testing or demo.
  .refine(
    (config) =>
      config.READ_ONLY ===
      (config.DEPLOYMENT_STAGE === "testing" || config.DEPLOYMENT_STAGE === "demo"),
    {
      error:
        "READ_ONLY must be true on the testing and demo stages (DEPLOYMENT_STAGE), and only there.",
    },
  )
  // A read-only stage never holds a real person's data, so nobody signs in there with Google.
  .refine(
    (config) =>
      !config.READ_ONLY ||
      (!config.GOOGLE_CLIENT_ID && !config.GOOGLE_CLIENT_SECRET && !config.BOOTSTRAP_ADMIN_EMAIL),
    {
      error:
        "A read-only stage has no Google sign-in and no bootstrap administrator: leave GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and BOOTSTRAP_ADMIN_EMAIL unset.",
    },
  )
  .refine(
    (config) => config.APP_ENV === "development" || config.READ_ONLY || config.GOOGLE_CLIENT_ID,
    { error: "GOOGLE_CLIENT_ID is required." },
  )
  .refine(
    (config) => config.APP_ENV === "development" || config.READ_ONLY || config.GOOGLE_CLIENT_SECRET,
    { error: "GOOGLE_CLIENT_SECRET is required." },
  )
  .refine(
    (config) =>
      config.APP_ENV === "development" || config.READ_ONLY || config.BOOTSTRAP_ADMIN_EMAIL,
    { error: "BOOTSTRAP_ADMIN_EMAIL is required." },
  );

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
    /** Testing and demo: every write is refused and the server assistant is off (approvedContext). */
    readOnly: config.READ_ONLY,
    demoAssistant: config.DEPLOYMENT_STAGE === "demo",
    auth: {
      APP_ORIGIN: origin,
      APP_ENV: config.APP_ENV,
      BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET,
      GOOGLE_CLIENT_ID: config.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: config.GOOGLE_CLIENT_SECRET,
      GOOGLE_TEST_ID_TOKEN_SECRET: config.GOOGLE_TEST_ID_TOKEN_SECRET,
      GUEST_ROLES: guestRolesOf(config.APP_ENV, origin, config.READ_ONLY),
      READ_ONLY: config.READ_ONLY,
    },
    bootstrapAdministratorEmail: config.BOOTSTRAP_ADMIN_EMAIL?.toLowerCase(),
    revision: config.GIT_SHA ?? "local",
    port: config.PORT,
  };
}
