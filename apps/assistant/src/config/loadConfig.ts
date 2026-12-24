import { createPublicKey, type KeyObject } from "node:crypto";

export type AssistantStage = "testing" | "production";

export type AssistantConfig = {
  readonly stage: AssistantStage;
  readonly port: number;
  readonly audience: string;
  readonly publicKey: KeyObject;
  readonly databaseUrl: string;
};

type StageSettings = {
  readonly port: number;
  readonly audience: string;
  readonly databaseUser: string;
};

const stages = {
  testing: { port: 4101, audience: "assistant-origin-testing", databaseUser: "assistant_testing" },
  production: {
    port: 4102,
    audience: "assistant-origin-production",
    databaseUser: "assistant_production",
  },
} as const satisfies Record<AssistantStage, StageSettings>;

const isStage = (value: string | undefined): value is AssistantStage =>
  value !== undefined && Object.hasOwn(stages, value);

const required = (env: Readonly<Record<string, string | undefined>>, name: string): string => {
  const value = env[name];

  if (value === undefined || value === "") throw new Error(`${name} is not set.`);

  return value;
};

const singlePublicKeyPem = /^\s*-----BEGIN PUBLIC KEY-----[\w+/=\s]+-----END PUBLIC KEY-----\s*$/;

const loadPublicKey = (pem: string): KeyObject => {
  if (!singlePublicKeyPem.test(pem))
    throw new Error("ASSISTANT_ORIGIN_PUBLIC_KEY_PEM must be a single PUBLIC KEY PEM.");

  const key = createPublicKey({ key: pem, format: "pem", type: "spki" });

  if (key.asymmetricKeyType !== "ed25519")
    throw new Error("ASSISTANT_ORIGIN_PUBLIC_KEY_PEM must be an ed25519 public key.");

  return key;
};

const parsedUrl = (databaseUrl: string): URL => {
  try {
    return new URL(databaseUrl);
  } catch {
    throw new Error("ASSISTANT_DATABASE_URL must be a valid URL.");
  }
};

const driverProtocols = ["postgres:", "postgresql:"];

const driverView = (databaseUrl: string): URL => {
  const { protocol } = parsedUrl(databaseUrl);

  if (!driverProtocols.includes(protocol) || !databaseUrl.toLowerCase().startsWith(protocol))
    throw new Error("ASSISTANT_DATABASE_URL must be a postgres URL with a host and a database.");

  return parsedUrl(`http:${databaseUrl.slice(protocol.length)}`);
};

const isReadableByDriver = (view: URL): boolean =>
  view.hostname !== "-" && view.pathname.slice(1) !== "";

const driverQueryParameters = ["sslmode", "channel_binding"];

const onlyDriverQueryParameters = (view: URL): boolean =>
  [...view.searchParams.keys()].every((key) => driverQueryParameters.includes(key));

const loginOf = (url: URL): string => {
  try {
    return decodeURIComponent(url.username);
  } catch {
    throw new Error("ASSISTANT_DATABASE_URL must be a valid URL.");
  }
};

const loadDatabaseUrl = (
  env: Readonly<Record<string, string | undefined>>,
  databaseUser: string,
) => {
  const databaseUrl = required(env, "ASSISTANT_DATABASE_URL");
  const view = driverView(databaseUrl);

  if (!isReadableByDriver(view))
    throw new Error("ASSISTANT_DATABASE_URL must be a postgres URL with a host and a database.");

  if (!onlyDriverQueryParameters(view))
    throw new Error(
      "ASSISTANT_DATABASE_URL may set only the sslmode and channel_binding query parameters.",
    );

  if (loginOf(view) !== databaseUser)
    throw new Error(`ASSISTANT_DATABASE_URL must sign in as ${databaseUser} for this stage.`);

  return databaseUrl;
};

export const loadConfig = (env: Readonly<Record<string, string | undefined>>): AssistantConfig => {
  const stage = env["ASSISTANT_STAGE"];

  if (!isStage(stage)) throw new Error("ASSISTANT_STAGE must be testing or production.");

  const { port, audience, databaseUser } = stages[stage];

  return {
    stage,
    port,
    audience,
    publicKey: loadPublicKey(required(env, "ASSISTANT_ORIGIN_PUBLIC_KEY_PEM")),
    databaseUrl: loadDatabaseUrl(env, databaseUser),
  };
};
