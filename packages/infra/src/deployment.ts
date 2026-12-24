import { assistantOriginStages } from "./assistantOrigin";

export type CloudStage = "testing" | "demo" | "production";

export const cloudStages = {
  testing: { domain: "testing.prumod.eu", readOnly: true, collector: true, fictionalData: false },
  demo: { domain: "demo.prumod.eu", readOnly: true, collector: false, fictionalData: true },
  production: { domain: "prumod.eu", readOnly: false, collector: true, fictionalData: false },
} as const satisfies Record<
  CloudStage,
  { domain: string; readOnly: boolean; collector: boolean; fictionalData: boolean }
>;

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
    workersDev: false,
    managed: true,
    appEnv: "production" as const,
    revision,
    readOnly,
    collector,
    fictionalData,
    databaseName: fictionalData ? fictionalDatabaseName : undefined,
  };
}

export const fictionalCompany = {
  COMPANY_NAME: "Cairn (demonstração)",
  COMPANY_MORADA: "Leiria",
  COMPANY_LOCATION_LABEL: "Leiria",
  COMPANY_LATITUDE: 39.7436,
  COMPANY_LONGITUDE: -8.8071,
} as const;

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

type AssistantOriginEnv = {
  ASSISTANT_ORIGIN_HOSTNAME: string;
  ASSISTANT_ORIGIN_AUDIENCE: string;
  ASSISTANT_ORIGIN_CLIENT_ID?: string;
  ASSISTANT_ORIGIN_CLIENT_SECRET?: string;
  ASSISTANT_ORIGIN_PRIVATE_KEY?: string;
};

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

export function rolePassword(
  name: "CAIRN_BACKUP_PASSWORD" | "CAIRN_COLLECTOR_PASSWORD",
  value: string,
) {
  if (!/^[A-Za-z0-9-]{32,128}$/.test(value)) {
    throw new Error(`${name} must be 32 to 128 characters: letters, digits or hyphens`);
  }

  return value;
}
