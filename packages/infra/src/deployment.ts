import { assistantOriginStages } from "./assistantOrigin";

export type CloudStage = "testing" | "demo" | "production";

/**
 * What each cloud stage is, decided here from the stage name and never from a GitHub variable, so
 * no environment setting can make production read-only or let a guest into it.
 *
 * - `readOnly`: nobody signs in with Google and nobody is the bootstrap administrator; the only way
 *   in is the read-only guest, the Worker refuses every write and the assistant is off. Such a stage
 *   never holds a real person's data.
 * - `collector`: the hourly collector signs in as `cairn_collector`, so the deploy gives it a login.
 * - `fictionalData`: the deploy writes the fictional company and the fictional discovery data that
 *   local development uses (`bun run seed:dev`), refreshed on every deploy. Its Neon database is
 *   named `fictionalDatabaseName`, which the seed requires of any database that is not local.
 */
export const cloudStages = {
  testing: { domain: "testing.prumod.eu", readOnly: true, collector: true, fictionalData: false },
  demo: { domain: "demo.prumod.eu", readOnly: true, collector: false, fictionalData: true },
  production: { domain: "prumod.eu", readOnly: false, collector: true, fictionalData: false },
} as const satisfies Record<
  CloudStage,
  { domain: string; readOnly: boolean; collector: boolean; fictionalData: boolean }
>;

/**
 * The Neon database name of the stage with fictional data. The deploy gives it to that stage's
 * project when it creates the project, and the fictional seed (apps/web seedLocalDiscovery.server.ts,
 * which repeats the name) writes to no other database that is not local. Testing and production
 * keep Neon's default database, so their URLs never name it.
 */
export const fictionalDatabaseName = "prumod_demo";

export function deploymentConfig(stage: string, dev: boolean, revision?: string) {
  if (dev) {
    if (stage !== "dev") throw new Error("Local development stage must be dev");

    return {
      domain: undefined,
      workersDev: undefined,
      managed: false,
      appEnv: "development" as const,
      revision: "local",
      readOnly: false,
      collector: false,
      fictionalData: false,
      databaseName: undefined,
    };
  }

  if (!Object.hasOwn(cloudStages, stage)) {
    throw new Error("Deployment stage must be testing, demo or production");
  }

  if (revision === undefined || !/^[a-f0-9]{40}$/.test(revision)) {
    throw new Error("GIT_SHA must be a full 40-character lowercase hexadecimal commit SHA");
  }

  // SAFETY: Object.hasOwn above proves the stage is one of the table's keys.
  const { domain, readOnly, collector, fictionalData } = cloudStages[stage as CloudStage];

  return {
    domain,
    // Alchemy defaults workersDev to true, which would also serve the Worker (and per-version
    // previews) on workers.dev. Cloud stages are reachable only through their custom domain.
    workersDev: false,
    // Cloud stages own their database and auth secret; local development reads them from the
    // environment.
    managed: true,
    appEnv: "production" as const,
    revision,
    readOnly,
    collector,
    fictionalData,
    // Only the fictional-data stage names its database; the others leave their project as it is.
    databaseName: fictionalData ? fictionalDatabaseName : undefined,
  };
}

/**
 * The demo stage's company: invented, in Leiria, like local development's «Cairn local», so the
 * fictional discovery data around Leiria falls inside its radius.
 */
export const fictionalCompany = {
  COMPANY_NAME: "Cairn (demonstração)",
  COMPANY_MORADA: "Leiria",
  COMPANY_LOCATION_LABEL: "Leiria",
  COMPANY_LATITUDE: 39.7436,
  COMPANY_LONGITUDE: -8.8071,
} as const;

/** The URL of the owner's database and host, signed in as the program role instead. */
export function roleUrl(ownerUrl: string, role: "cairn_web" | "cairn_collector", password: string) {
  const url = new URL(ownerUrl);

  url.username = role;
  url.password = password;

  return url.toString();
}

type CompanySeedInput = {
  COMPANY_NAME: string;
  COMPANY_MORADA: string;
  COMPANY_LOCATION_LABEL: string;
  COMPANY_LATITUDE: number;
  COMPANY_LONGITUDE: number;
};

/**
 * The company seed's environment, from the deploy's GitHub variables. Throws before any resource
 * changes when a coordinate is out of range: the seed is insert-only, so a wrong company could
 * only be repaired by hand.
 */
export function companySeedEnvironment(
  input: CompanySeedInput,
): Record<keyof CompanySeedInput, string> {
  if (Math.abs(input.COMPANY_LATITUDE) > 90)
    throw new RangeError("COMPANY_LATITUDE must be between -90 and 90.");

  if (Math.abs(input.COMPANY_LONGITUDE) > 180)
    throw new RangeError("COMPANY_LONGITUDE must be between -180 and 180.");

  return {
    ...input,
    COMPANY_LATITUDE: String(input.COMPANY_LATITUDE),
    COMPANY_LONGITUDE: String(input.COMPANY_LONGITUDE),
  };
}

/**
 * The assistant's optional deploy inputs, each left out when empty. Throws before any resource
 * changes when the daily request limit is not a whole number from 1 to 1000, which the Worker
 * would otherwise refuse on every request.
 */
export function assistantSettings(input: {
  anthropicApiKey: string;
  anthropicModel: string;
  dailyRequests: string;
}) {
  const present = (value: string) => (value.trim() === "" ? undefined : value.trim());
  const dailyRequests = present(input.dailyRequests);

  if (dailyRequests !== undefined && !/^[1-9][0-9]{0,2}$|^1000$/.test(dailyRequests))
    throw new RangeError("ASSISTANT_DAILY_REQUESTS must be a whole number from 1 to 1000.");

  return {
    anthropicApiKey: present(input.anthropicApiKey),
    anthropicModel: present(input.anthropicModel),
    dailyRequests,
  };
}

/** The Worker bindings that reach the assistant origin: two public values and, when set, three secrets. */
type AssistantOriginEnv = {
  ASSISTANT_ORIGIN_HOSTNAME: string;
  ASSISTANT_ORIGIN_AUDIENCE: string;
  ASSISTANT_ORIGIN_CLIENT_ID?: string;
  ASSISTANT_ORIGIN_CLIENT_SECRET?: string;
  ASSISTANT_ORIGIN_PRIVATE_KEY?: string;
};

/**
 * What the Worker of a stage needs to call its assistant origin: the stage's public hostname and
 * audience, from the same table the tunnel stack and the listener use, and each of the Access
 * service token and the signing key that is set, since an unset GitHub secret arrives empty and is
 * left out (the Worker then reads the origin as not configured). Throws before any resource changes
 * when the key is not a PKCS8 PEM, which the Worker would otherwise refuse on every request. The
 * messages never quote a value.
 */
export function assistantOriginSettings(
  stage: string,
  input: { clientId: string; clientSecret: string; privateKey: string },
) {
  if (!Object.hasOwn(assistantOriginStages, stage))
    throw new Error(`The assistant origin has no stage ${stage}.`);

  // SAFETY: Object.hasOwn above proves the stage is one of the table's keys.
  const origin = assistantOriginStages[stage as keyof typeof assistantOriginStages];

  const present = (value: string) => (value.trim() === "" ? undefined : value.trim());
  const clientId = present(input.clientId);
  const clientSecret = present(input.clientSecret);
  const privateKey = present(input.privateKey);

  if (
    privateKey !== undefined &&
    !/^-{5}BEGIN PRIVATE KEY-{5}[A-Za-z0-9+/=\s]+-{5}END PRIVATE KEY-{5}$/.test(privateKey)
  )
    throw new Error("ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM private key.");

  const settings: AssistantOriginEnv = {
    ASSISTANT_ORIGIN_HOSTNAME: origin.hostname,
    ASSISTANT_ORIGIN_AUDIENCE: origin.audience,
  };

  if (clientId !== undefined) settings.ASSISTANT_ORIGIN_CLIENT_ID = clientId;

  if (clientSecret !== undefined) settings.ASSISTANT_ORIGIN_CLIENT_SECRET = clientSecret;

  if (privateKey !== undefined) settings.ASSISTANT_ORIGIN_PRIVATE_KEY = privateKey;

  return settings;
}

/**
 * The stage's assistant login password, or undefined when it is empty: the assistant origin is
 * optional, and a deploy without its password leaves the login alone. Checked before the deploy
 * declares any resource, like the collector's. The message never quotes the value.
 */
export function assistantLoginPassword(value: string) {
  const present = value.trim();

  if (present === "") return undefined;

  if (!/^[A-Za-z0-9-]{32,128}$/.test(present)) {
    throw new Error(
      "CAIRN_ASSISTANT_PASSWORD must be 32 to 128 characters: letters, digits or hyphens",
    );
  }

  return present;
}

/**
 * The collector role's password, checked before the deploy declares any resource. It becomes part
 * of a SQL statement and of a URL, so only letters, digits and hyphens are accepted. The message
 * never quotes the value.
 */
export function collectorPassword(value: string) {
  if (!/^[A-Za-z0-9-]{32,128}$/.test(value)) {
    throw new Error(
      "CAIRN_COLLECTOR_PASSWORD must be 32 to 128 characters: letters, digits or hyphens",
    );
  }

  return value;
}
