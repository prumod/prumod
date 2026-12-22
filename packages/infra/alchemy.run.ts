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
  collectorPassword as checkedCollectorPassword,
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

// Cloud stages provision their own Neon project (migrations applied on deploy) and auth secret, so
// the database URL and secret never pass through a developer's machine. Local development reads
// them from the environment. The Worker signs in as cairn_web, never as the owner.
const database = Effect.gen(function* () {
  const { managed, readOnly, collector, fictionalData, databaseName } = yield* deployment;

  if (!managed) return yield* Config.Redacted("DATABASE_URL");

  // Read and checked before any resource is declared: Alchemy evaluates the whole stack before it
  // plans, so a missing, empty or malformed value (`Config.Redacted` accepts an empty string)
  // stops the deploy before anything changes. A stage without the collector (demo) gives
  // cairn_collector no login: an empty password leaves the role alone (giveRoleLogins.ts).
  const collectorPassword = collector
    ? yield* Config.Redacted("CAIRN_COLLECTOR_PASSWORD").pipe(
        Effect.map((secret) => Redacted.make(checkedCollectorPassword(Redacted.value(secret)))),
      )
    : Redacted.make("");

  // The assistant origin's login for this stage, optional: without its password the deploy leaves
  // the login alone. The owner chooses the password once and also gives it to the PC's listener.
  // Read-only stages never connect to the assistant origin or read its password.
  const stage = yield* Alchemy.Stage;

  const assistantPassword = readOnly
    ? Redacted.make("")
    : yield* Config.Redacted("CAIRN_ASSISTANT_PASSWORD").pipe(
        Config.withDefault(Redacted.make("")),
        Effect.map((secret) => Redacted.make(assistantLoginPassword(Redacted.value(secret)) ?? "")),
      );

  // The demo stage's company is the fictional one; the others come from the GitHub variables.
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

  // Only the cloud stages are managed. Retained: a destroy, a removed declaration or a replacement
  // forgets the project in Alchemy's state but never deletes the database.
  const project = yield* Neon.Project("database", {
    region: "aws-eu-central-1",
    // Alchemy asks for 24 h by default; Neon Free caps history retention at 6 h and rejects the
    // create request otherwise.
    historyRetentionSeconds: 21600,
    migrations: "../db/migrations",
    // Demo only (`fictionalDatabaseName`): the name the fictional seed requires. Testing and
    // production pass undefined, which Alchemy reads as no name: their project keeps its database.
    databaseName,
  }).pipe(Alchemy.RemovalPolicy.retain());

  const webPassword = yield* Alchemy.makeRandom("cairn-web-password");

  // After the migrations, which create the roles: gives cairn_web and cairn_collector their
  // logins by SQL as the owner (the Neon API would make them neon_superuser). Every deploy.
  const roleLogins = yield* Command.Exec("database-role-logins", {
    command: "bun scripts/giveRoleLogins.ts",
    cwd: "../db",
    env: {
      DATABASE_URL: Output.map(project.pooledConnectionUri, Redacted.make),
      CAIRN_WEB_PASSWORD: webPassword,
      // An empty password leaves that role alone (giveRoleLogins.ts).
      CAIRN_COLLECTOR_PASSWORD: collectorPassword,
      ASSISTANT_LOGIN_ROLE: `assistant_${stage}`,
      CAIRN_ASSISTANT_PASSWORD: assistantPassword,
    },
    memo: false,
  });

  // After the migrations: creates the installation's company unless it has one (insert-only, so a
  // later deploy with other values changes nothing). Every deploy, so a lost row comes back.
  const seed = yield* Command.Exec("company-seed", {
    command: "bun run seed:company",
    cwd: "../../apps/web",
    env: { DATABASE_URL: Output.map(project.pooledConnectionUri, Redacted.make), ...company },
    memo: false,
  });

  // Demo only: after the migrations, writes the fictional discovery data of local development
  // (upserted, with dates counted from today, so every deploy refreshes it). The seed writes to a
  // database that is not local only when its name is demo's (`fictionalDatabaseName`), and still
  // refuses one that holds a real person or a concurso it did not write (seedLocalDiscovery.server.ts).
  const fictionalSeed = fictionalData
    ? yield* Command.Exec("fictional-discovery-seed", {
        command: "bun run seed:dev",
        cwd: "../../apps/web",
        env: { DATABASE_URL: Output.map(project.pooledConnectionUri, Redacted.make) },
        memo: false,
      })
    : undefined;

  // The hashes are only listed so the Worker deploys after the logins, the company and, on demo,
  // the fictional data exist (another stage lists the company seed's hash again in its place).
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

// Production requires the Google OAuth client and the bootstrap administrator. A read-only stage
// (testing, demo) never gets them, whatever the GitHub environment holds: nobody signs in there
// with Google, so it holds no real person's data. Local development may leave them unset: Google
// sign-in is then unavailable and a developer signs in as a guest (apps/web config.server.ts).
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

// The assistant's model on the cloud stages: the Workers AI binding on both, and Anthropic instead
// once its API key is set (owner decision, 2026-12-03). The Anthropic inputs are optional: an
// unset GitHub secret or variable arrives empty and is left out. Local development has neither.
type AssistantWorkerEnv = {
  AI: Cloudflare.Workers.AIBinding;
  ANTHROPIC_API_KEY?: Redacted.Redacted<string>;
  ANTHROPIC_MODEL?: string;
  ASSISTANT_DAILY_REQUESTS?: string;
  // The assistant origin on the owner's PC (#394): the stage's public hostname and audience, and the
  // Access service token and signing key, each left out when its GitHub secret is not set.
  ASSISTANT_ORIGIN_HOSTNAME: string;
  ASSISTANT_ORIGIN_AUDIENCE: string;
  ASSISTANT_ORIGIN_CLIENT_ID?: Redacted.Redacted<string>;
  ASSISTANT_ORIGIN_CLIENT_SECRET?: Redacted.Redacted<string>;
  ASSISTANT_ORIGIN_PRIVATE_KEY?: Redacted.Redacted<string>;
};

const assistant = Effect.gen(function* () {
  const { managed, readOnly } = yield* deployment;

  // Read-only stages need no model binding or assistant origin. Demo uses the scripted runtime.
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

// Alchemy does not resolve Effect-valued `domain`/`workersDev` props before it reads them to build
// the Worker's own URL, so the deployment config is resolved here and passed as plain values.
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
      // Decided by the stage name in deploymentConfig, never by a GitHub variable.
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

// The cloud stages keep their state in the Cloudflare state store so CI deploys share one state.
// Other stages keep local state. Copy production's local state with
// `scripts/copy-production-state.ts` before a production deploy uses this store.
const stateStore = Effect.gen(function* () {
  const stage = yield* Alchemy.Stage;

  return stage === "testing" || stage === "demo" || stage === "production"
    ? Cloudflare.state()
    : Alchemy.localState();
});

export default Alchemy.Stack(
  "cairn",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Neon.providers()),
    state: Layer.unwrap(stateStore),
  },
  Effect.gen(function* () {
    const webWorker = yield* web;

    return {
      web: webWorker.url,
    };
  }),
);
