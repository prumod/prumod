import * as Alchemy from "alchemy";
import * as Cloudflare from "alchemy/Cloudflare";
import * as Command from "alchemy/Command";
import * as Neon from "alchemy/Neon";
import * as Output from "alchemy/Output";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import "varlock/auto-load";
import {
  assistantLoginPassword,
  assistantOriginSettings,
  assistantSettings,
  rolePassword,
  companySeedEnvironment,
  deploymentConfig,
  fictionalCompany,
  roleUrl,
} from "./src/deployment";
import { rateLimitBindings } from "./src/rateLimitBindings";
import { rateLimitStageOf } from "./src/rateLimits";

const deployment = Effect.gen(function* () {
  const { dev } = yield* Alchemy.AlchemyContext;
  const stage = yield* Alchemy.Stage;
  const revision = dev ? undefined : yield* Config.NonEmptyString("GIT_SHA");

  return yield* Effect.sync(() => deploymentConfig(stage, dev, revision));
});

const database = Effect.gen(function* () {
  const { managed, readOnly, collector, fictionalData, databaseName } = yield* deployment;

  if (!managed) return yield* Config.Redacted("DATABASE_URL");

  const stage = yield* Alchemy.Stage;

  const passwordFor = (name: "CAIRN_BACKUP_PASSWORD" | "CAIRN_COLLECTOR_PASSWORD") =>
    Config.Redacted(name).pipe(
      Effect.map((secret) => Redacted.make(rolePassword(name, Redacted.value(secret)))),
    );

  const backupPassword =
    stage === "production" ? yield* passwordFor("CAIRN_BACKUP_PASSWORD") : Redacted.make("");

  const collectorPassword = collector
    ? yield* passwordFor("CAIRN_COLLECTOR_PASSWORD")
    : Redacted.make("");

  const assistantPassword = readOnly
    ? Redacted.make("")
    : yield* Config.Redacted("CAIRN_ASSISTANT_PASSWORD").pipe(
        Config.withDefault(Redacted.make("")),
        Effect.map((secret) => Redacted.make(assistantLoginPassword(Redacted.value(secret)) ?? "")),
      );

  const company = companySeedEnvironment(
    fictionalData
      ? fictionalCompany
      : {
          COMPANY_NAME: yield* Config.NonEmptyString("COMPANY_NAME"),
          COMPANY_MORADA: yield* Config.NonEmptyString("COMPANY_MORADA"),
          COMPANY_LOCATION_LABEL: yield* Config.NonEmptyString("COMPANY_LOCATION_LABEL"),
          COMPANY_LATITUDE: yield* Config.Finite("COMPANY_LATITUDE"),
          COMPANY_LONGITUDE: yield* Config.Finite("COMPANY_LONGITUDE"),
        },
  );

  const project = yield* Neon.Project("database", {
    region: "aws-eu-central-1",
    historyRetentionSeconds: 21600,
    migrations: "../db/migrations",
    databaseName,
  }).pipe(Alchemy.RemovalPolicy.retain());

  const webPassword = yield* Alchemy.makeRandom("cairn-web-password");

  const roleLogins = yield* Command.Exec("database-role-logins", {
    command: "bun scripts/giveRoleLogins.ts",
    cwd: "../db",
    env: {
      DATABASE_URL: Output.map(project.pooledConnectionUri, Redacted.make),
      CAIRN_WEB_PASSWORD: webPassword,
      CAIRN_COLLECTOR_PASSWORD: collectorPassword,
      CAIRN_BACKUP_PASSWORD: backupPassword,
      ASSISTANT_LOGIN_ROLE: `assistant_${stage}`,
      CAIRN_ASSISTANT_PASSWORD: assistantPassword,
    },
    memo: false,
  });

  const seed = yield* Command.Exec("company-seed", {
    command: "bun run seed:company",
    cwd: "../../apps/web",
    env: { DATABASE_URL: Output.map(project.pooledConnectionUri, Redacted.make), ...company },
    memo: false,
  });

  const fictionalSeed = fictionalData
    ? yield* Command.Exec("fictional-discovery-seed", {
        command: "bun run seed:dev",
        cwd: "../../apps/web",
        env: { DATABASE_URL: Output.map(project.pooledConnectionUri, Redacted.make) },
        memo: false,
      })
    : undefined;

  return Output.all(
    project.pooledConnectionUri,
    webPassword,
    roleLogins.hash,
    seed.hash,
    (fictionalSeed ?? seed).hash,
  ).pipe(
    Output.map(([ownerUrl, password]) =>
      Redacted.make(roleUrl(ownerUrl, "cairn_web", Redacted.value(password))),
    ),
  );
});

const authSecret = Effect.gen(function* () {
  const { managed } = yield* deployment;

  return managed
    ? yield* Alchemy.makeRandom("better-auth-secret")
    : yield* Config.Redacted("BETTER_AUTH_SECRET");
});

const googleClient = Effect.gen(function* () {
  const { managed, readOnly } = yield* deployment;

  if (readOnly)
    return {
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: Redacted.make(""),
      BOOTSTRAP_ADMIN_EMAIL: "",
    };

  if (managed)
    return {
      GOOGLE_CLIENT_ID: yield* Config.NonEmptyString("GOOGLE_CLIENT_ID"),
      GOOGLE_CLIENT_SECRET: yield* Config.Redacted("GOOGLE_CLIENT_SECRET"),
      BOOTSTRAP_ADMIN_EMAIL: yield* Config.NonEmptyString("BOOTSTRAP_ADMIN_EMAIL"),
    };

  return {
    GOOGLE_CLIENT_ID: yield* Config.String("GOOGLE_CLIENT_ID").pipe(Config.withDefault("")),
    GOOGLE_CLIENT_SECRET: yield* Config.Redacted("GOOGLE_CLIENT_SECRET").pipe(
      Config.withDefault(Redacted.make("")),
    ),
    BOOTSTRAP_ADMIN_EMAIL: yield* Config.String("BOOTSTRAP_ADMIN_EMAIL").pipe(
      Config.withDefault(""),
    ),
  };
});

type AssistantWorkerEnv = {
  AI: Cloudflare.Workers.AIBinding;
  ANTHROPIC_API_KEY?: Redacted.Redacted<string>;
  ANTHROPIC_MODEL?: string;
  ASSISTANT_DAILY_REQUESTS?: string;
  ASSISTANT_ORIGIN_HOSTNAME: string;
  ASSISTANT_ORIGIN_AUDIENCE: string;
  ASSISTANT_ORIGIN_CLIENT_ID?: Redacted.Redacted<string>;
  ASSISTANT_ORIGIN_CLIENT_SECRET?: Redacted.Redacted<string>;
  ASSISTANT_ORIGIN_PRIVATE_KEY?: Redacted.Redacted<string>;
};

const assistant = Effect.gen(function* () {
  const { managed, readOnly } = yield* deployment;

  if (!managed || readOnly) return {};

  const stage = yield* Alchemy.Stage;

  const optional = (name: string) => Config.String(name).pipe(Config.withDefault(""));

  const settings = assistantSettings({
    anthropicApiKey: yield* optional("ANTHROPIC_API_KEY"),
    anthropicModel: yield* optional("ANTHROPIC_MODEL"),
    dailyRequests: yield* optional("ASSISTANT_DAILY_REQUESTS"),
  });

  const optionalSecret = (name: string) =>
    Config.Redacted(name).pipe(
      Config.withDefault(Redacted.make("")),
      Effect.map((secret) => Redacted.value(secret)),
    );

  const origin = assistantOriginSettings(stage, {
    clientId: yield* optionalSecret("ASSISTANT_ORIGIN_CLIENT_ID"),
    clientSecret: yield* optionalSecret("ASSISTANT_ORIGIN_CLIENT_SECRET"),
    privateKey: yield* optionalSecret("ASSISTANT_ORIGIN_PRIVATE_KEY"),
  });

  const env: AssistantWorkerEnv = {
    AI: Cloudflare.Workers.AI(),
    ASSISTANT_ORIGIN_HOSTNAME: origin.ASSISTANT_ORIGIN_HOSTNAME,
    ASSISTANT_ORIGIN_AUDIENCE: origin.ASSISTANT_ORIGIN_AUDIENCE,
  };

  if (origin.ASSISTANT_ORIGIN_CLIENT_ID !== undefined)
    env.ASSISTANT_ORIGIN_CLIENT_ID = Redacted.make(origin.ASSISTANT_ORIGIN_CLIENT_ID);

  if (origin.ASSISTANT_ORIGIN_CLIENT_SECRET !== undefined)
    env.ASSISTANT_ORIGIN_CLIENT_SECRET = Redacted.make(origin.ASSISTANT_ORIGIN_CLIENT_SECRET);

  if (origin.ASSISTANT_ORIGIN_PRIVATE_KEY !== undefined)
    env.ASSISTANT_ORIGIN_PRIVATE_KEY = Redacted.make(origin.ASSISTANT_ORIGIN_PRIVATE_KEY);

  if (settings.anthropicApiKey !== undefined)
    env.ANTHROPIC_API_KEY = Redacted.make(settings.anthropicApiKey);

  if (settings.anthropicModel !== undefined) env.ANTHROPIC_MODEL = settings.anthropicModel;

  if (settings.dailyRequests !== undefined) env.ASSISTANT_DAILY_REQUESTS = settings.dailyRequests;

  return env;
});

export const web = Effect.gen(function* () {
  const { domain, workersDev, appEnv, revision, readOnly } = yield* deployment;
  const stage = yield* Alchemy.Stage;

  const posthogToken =
    stage === "production" ? yield* Config.NonEmptyString("POSTHOG_PROJECT_TOKEN") : "";

  return yield* Cloudflare.Website.Vite("web", {
    rootDir: "../../apps/web",
    main: "src/worker.ts",
    domain,
    workersDev,
    compatibility: {
      date: "2026-10-09",
      flags: [],
    },
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: true, headSamplingRate: 1 },
      traces: { enabled: true, headSamplingRate: 1 },
    },
    env: {
      DATABASE_URL: database,
      BETTER_AUTH_SECRET: authSecret,
      ...(yield* googleClient),
      APP_ORIGIN: Cloudflare.Worker.URL,
      APP_ENV: appEnv,
      GIT_SHA: revision,
      DEPLOYMENT_STAGE: stage,
      READ_ONLY: readOnly ? "true" : "false",
      POSTHOG_PROJECT_TOKEN: posthogToken,
      ...rateLimitBindings(rateLimitStageOf(stage)),
      ...(yield* assistant),
    },
    dev: {
      port: 3001,
    },
  });
});

export type WebEnv = Cloudflare.InferEnv<Effect.Success<typeof web>>;

const stateStore = Effect.gen(function* () {
  const stage = yield* Alchemy.Stage;

  return stage === "testing" || stage === "demo" || stage === "production"
    ? Cloudflare.state()
    : Alchemy.localState();
});

const backupBucket = Effect.gen(function* () {
  const stage = yield* Alchemy.Stage;

  if (stage !== "production") return undefined;

  return yield* Cloudflare.R2.Bucket("backup", {
    name: "prumod-backups",
    jurisdiction: "eu",
    storageClass: "Standard",
    publicAccess: false,
    lifecycleRules: [
      {
        id: "abort-incomplete-multipart-uploads",
        abortMultipartUploadsTransition: { condition: { type: "Age", maxAge: 7 * 24 * 60 * 60 } },
      },
    ],
  }).pipe(Alchemy.RemovalPolicy.retain());
});

export default Alchemy.Stack(
  "cairn",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Neon.providers()),
    state: Layer.unwrap(stateStore),
  },
  Effect.gen(function* () {
    const webWorker = yield* web;
    const bucket = yield* backupBucket;

    return {
      web: webWorker.url,
      backupBucket: bucket?.bucketName,
    };
  }),
);
