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
    GOOGLE_CLIENT_ID: required("GOOGLE_CLIENT_ID"),
    GOOGLE_CLIENT_SECRET: required("GOOGLE_CLIENT_SECRET"),
    GOOGLE_TEST_ID_TOKEN_SECRET: z.string().trim().optional(),
    BOOTSTRAP_ADMIN_EMAIL: required("BOOTSTRAP_ADMIN_EMAIL"),
    GIT_SHA: z.string().optional(),
  })
  .refine((config) => config.APP_ENV !== "production" || schemeOf(config.APP_ORIGIN) === "https:", {
    error: "Production APP_ORIGIN must use HTTPS.",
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
      GOOGLE_TEST_ID_TOKEN_SECRET: config.GOOGLE_TEST_ID_TOKEN_SECRET || undefined,
    },
    bootstrapAdministratorEmail: config.BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
    revision: config.GIT_SHA ?? "local",
    port: config.PORT,
  };
}
