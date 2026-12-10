import { createPublicKey, type KeyObject } from "node:crypto";

export type AssistantStage = "testing" | "production";

export type AssistantConfig = {
  readonly stage: AssistantStage;
  readonly port: number;
  readonly audience: string;
  /** The stage's Ed25519 key; the only key its handler accepts. */
  readonly publicKey: KeyObject;
  readonly databaseUrl: string;
};

type StageSettings = {
  readonly port: number;
  readonly audience: string;
  /** The stage's own login, which inherits cairn_assistant and nothing else. */
  readonly databaseUser: string;
};

// Must match the stage table of the assistant origin's infrastructure in packages/infra; this app must not import it.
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

// The text must be exactly one PUBLIC KEY block: createPublicKey derives a public key from a private
// one, and reads only the first block of a value that carries a second.
const singlePublicKeyPem = /^\s*-----BEGIN PUBLIC KEY-----[\w+/=\s]+-----END PUBLIC KEY-----\s*$/;

const loadPublicKey = (pem: string): KeyObject => {
  if (!singlePublicKeyPem.test(pem))
    throw new Error("ASSISTANT_ORIGIN_PUBLIC_KEY_PEM must be a single PUBLIC KEY PEM.");

  const key = createPublicKey({ key: pem, format: "pem", type: "spki" });

  if (key.asymmetricKeyType !== "ed25519")
    throw new Error("ASSISTANT_ORIGIN_PUBLIC_KEY_PEM must be an ed25519 public key.");

  return key;
};

// The parser's error carries the whole URL, password included, so the message names only the variable.
const parsedUrl = (databaseUrl: string): URL => {
  try {
    return new URL(databaseUrl);
  } catch {
    throw new Error("ASSISTANT_DATABASE_URL must be a valid URL.");
  }
};

const driverProtocols = ["postgres:", "postgresql:"];

// The Neon driver reads the URL by cutting its protocol off the raw text and reparsing the rest as an
// http URL (@neondatabase/serverless@1.2.0, the function di). This does the same, so the host, login and
// database judged here are the ones the driver uses. Text that does not begin with its protocol, such as
// a leading space, is refused: the cut would start in the wrong place.
const driverView = (databaseUrl: string): URL => {
  const { protocol } = parsedUrl(databaseUrl);

  if (!driverProtocols.includes(protocol) || !databaseUrl.toLowerCase().startsWith(protocol))
    throw new Error("ASSISTANT_DATABASE_URL must be a postgres URL with a host and a database.");

  return parsedUrl(`http:${databaseUrl.slice(protocol.length)}`);
};

// The driver reads "-" as no host, and cannot connect to a URL with no database name. Startup refuses the
// same URLs, so a bad one stops startup, not every request.
const isReadableByDriver = (view: URL): boolean =>
  view.hostname !== "-" && view.pathname.slice(1) !== "";

// The driver keeps the query string as it is, so a query key the login check does not read reaches the
// database proxy unchecked: ?user= or ?options= could name another login. Only these two are allowed.
const driverQueryParameters = ["sslmode", "channel_binding"];

const onlyDriverQueryParameters = (view: URL): boolean =>
  [...view.searchParams.keys()].every((key) => driverQueryParameters.includes(key));

// The URL keeps its login percent-encoded and the driver decodes it, so the check decodes it too.
const loginOf = (url: URL): string => {
  try {
    return decodeURIComponent(url.username);
  } catch {
    throw new Error("ASSISTANT_DATABASE_URL must be a valid URL.");
  }
};

// A stage signs in only as its own login, so the testing handler cannot run on the production login.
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

/** Reads the stage, its key and its database login from the environment; throws at startup if any is wrong. */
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
