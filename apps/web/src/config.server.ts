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

const required = (name: string) => {
  const message = `${name} is required.`;

  return z.string({ error: message }).trim().min(1, { error: message });
};

const schemeOf = (origin: string) => (URL.canParse(origin) ? new URL(origin).protocol : "");

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function guestRolesOf(
  appEnvironment: string,
  origin: string,
  readOnly: boolean,
): readonly GuestRole[] {
  if (readOnly) return ["user"];

  if (appEnvironment === "development" && loopbackHosts.has(new URL(origin).hostname))
    return ["administrator", "user"];

  if (appEnvironment === "development" && new URL(origin).hostname.endsWith(".ts.net"))
    return ["user"];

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
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GOOGLE_TEST_ID_TOKEN_SECRET: optional,
    BOOTSTRAP_ADMIN_EMAIL: optional,
    GIT_SHA: z.string().optional(),
    DEPLOYMENT_STAGE: optional,
    READ_ONLY: z
      .enum(["true", "false"], { error: "READ_ONLY must be true or false." })
      .optional()
      .transform((value) => value === "true"),
  })
  .refine((config) => config.APP_ENV !== "production" || schemeOf(config.APP_ORIGIN) === "https:", {
    error: "Production APP_ORIGIN must use HTTPS.",
  })
  .refine(
    (config) =>
      config.READ_ONLY ===
      (config.DEPLOYMENT_STAGE === "testing" || config.DEPLOYMENT_STAGE === "demo"),
    {
      error:
        "READ_ONLY must be true on the testing and demo stages (DEPLOYMENT_STAGE), and only there.",
    },
  )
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
