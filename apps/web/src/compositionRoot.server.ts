import { createAnthropic } from "@ai-sdk/anthropic";
import type { Database } from "@prumod/db";
import { Log } from "@prumod/shared/log";
import { PlaceCatalogue } from "@prumod/shared/places";
import { createWorkersAI, type WorkersAISettings } from "workers-ai-provider";
import { z } from "zod";
import {
  ASSISTANT_UNAVAILABLE_NOW,
  ConfirmChangesUseCase,
  ClearUnsentContextUseCase,
  DEFAULT_DAILY_REQUESTS,
  CiteUseCase,
  CommentUseCase,
  contextActions,
  DeleteContextItemUseCase,
  EditContextItemUseCase,
  GetContextUseCase,
  GetConversationUseCase,
  ModelInput,
  NewConversationUseCase,
  ReadOriginConversationUseCase,
  RevertUseCase,
  ScriptedAssistantRuntime,
  UnconfiguredAssistantOrigin,
  SendMessageUseCase,
  SetAssistantModeUseCase,
  type AssistantRunOutput,
  type AssistantOrigin,
  type AssistantRuntime,
  type AssistantSummarizeOutput,
  type AssistantUnavailableReason,
} from "./pages/discovery/modules/assistant/assistant.js";
import {
  AiSdkAssistantRuntime,
  AssistantOriginClient,
  type AssistantOriginSettings,
  DrizzleAssistantPreferenceRepository,
  DrizzleContextItemRepository,
  type AiSdkModelSettings,
  DrizzleConversationRepository,
  PostHogAlertClient,
} from "./pages/discovery/modules/assistant/assistant.server.js";
import { companyActions, UpdateCompanyProfileUseCase } from "./shared/modules/company/company.js";
import {
  ChangeViewUseCase,
  concursoActions,
  discoveryActions,
  FindConcursoUseCase,
  FindLotesUseCase,
  GetComparisonUseCase,
  GetCitableConcursoUseCase,
  GetConcursoUseCase,
  ListLotesUseCase,
  loteCategoriaActions,
  SetLoteCategoriaUseCase,
  type DiscoveryActionContext,
  type DiscoveryView,
} from "./shared/modules/discovery/discovery.js";
import {
  DrizzleLoteCategoriaRepository,
  DrizzleLoteRepository,
  DrizzleRecolhaRepository,
} from "./shared/modules/discovery/discovery.server.js";
import { DrizzleAccessRepository } from "./shared/modules/access/access.server.js";
import type { AccessRepository } from "./shared/modules/access/access.js";
import { ActionCatalogue } from "./shared/actions/actions.js";
import { requestIdOf, requestLog } from "./shared/observability/observability.js";
import type { Company, CompanyRepository } from "./shared/modules/company/company.js";
import { DrizzleCompanyRepository } from "./shared/modules/company/company.server.js";

import type { AssistantProvider } from "./pages/privacy/modules/assistantProvider/assistantProvider.js";

const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";
const DEFAULT_WORKERS_AI_MODEL = "@cf/openai/gpt-oss-120b";

/**
 * Claude's settings (design «Model input», Configuration): effort `low`, and the cache on the
 * prefix (tools and instructions) and on the history.
 */
const ANTHROPIC_SETTINGS: AiSdkModelSettings = {
  callOptions: { anthropic: { effort: "low" } },
  cacheBreakpoint: { anthropic: { cacheControl: { type: "ephemeral" } } },
};

/**
 * Local test stage only: this cookie makes the scripted model answer as unavailable, with its
 * value as the reason, so the browser tests can show the panel's unavailable messages.
 */
export const SCRIPTED_MODEL_UNAVAILABLE_COOKIE = "prumod-test-model-unavailable";

const unavailableReasonSchema = z.enum(["error", "spendLimit", "dailyLimit"]);

type WorkersAiBinding = NonNullable<WorkersAISettings["binding"]>;

const assistantEnvSchema = z.object({
  DEPLOYMENT_STAGE: z.string().optional(),
  APP_ENV: z.string().optional(),
  READ_ONLY: z.string().optional(),
  ASSISTANT_PROVIDER: z.enum(["scripted", "workers-ai", "anthropic"]).optional(),
  ASSISTANT_DAILY_REQUESTS: z.coerce.number().int().min(1).max(1000).optional(),
  ANTHROPIC_API_KEY: z.string().trim().min(1).optional(),
  ANTHROPIC_BASE_URL: z.string().trim().min(1).optional(),
  ANTHROPIC_MODEL: z.string().trim().min(1).optional(),
  WORKERS_AI_MODEL: z.string().trim().min(1).optional(),
  POSTHOG_PROJECT_TOKEN: z.string().trim().optional(),
  AI: z.custom<WorkersAiBinding>((value) => value !== null && value !== undefined).optional(),
});

/** Blank text, as an unset GitHub secret arrives, reads as not set. */
const optionalText = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value.trim() === "" ? undefined : value.trim()));

const originHostnameMessage = "ASSISTANT_ORIGIN_HOSTNAME must be a hostname.";
const originPrivateKeyMessage = "ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM private key.";

/**
 * The assistant origin's values: the stage's hostname and audience (public) and the Access service
 * token and the stage's signing key (secrets). A value that is set must be well formed; the origin is
 * configured only when all five are set. The messages never quote a value.
 */
const assistantOriginEnvSchema = z.object({
  ASSISTANT_ORIGIN_HOSTNAME: optionalText.refine(
    (value) => value === undefined || /^[a-z0-9.-]+$/i.test(value),
    { error: originHostnameMessage },
  ),
  ASSISTANT_ORIGIN_AUDIENCE: optionalText,
  ASSISTANT_ORIGIN_CLIENT_ID: optionalText,
  ASSISTANT_ORIGIN_CLIENT_SECRET: optionalText,
  ASSISTANT_ORIGIN_PRIVATE_KEY: optionalText.refine(
    (value) =>
      value === undefined ||
      /^-{5}BEGIN PRIVATE KEY-{5}[A-Za-z0-9+/=\s]+-{5}END PRIVATE KEY-{5}$/.test(value),
    { error: originPrivateKeyMessage },
  ),
});

export type AssistantEnvironment = z.input<typeof assistantEnvSchema> &
  z.input<typeof assistantOriginEnvSchema>;

type AssistantRuntimeChoice =
  | { readonly kind: "scripted"; readonly unavailable?: AssistantUnavailableReason }
  | { readonly kind: "unconfigured" }
  | { readonly kind: "workers-ai"; readonly binding: WorkersAiBinding; readonly modelId: string }
  | {
      readonly kind: "anthropic";
      readonly apiKey: string;
      readonly baseURL?: string;
      readonly modelId: string;
    };

type ResolvedRuntimeChoice = {
  readonly choice: AssistantRuntimeChoice;
  readonly dailyLimit: number;
  readonly historyTokenLimit: number;
};

/** The runtime of a hosted stage that has no model provider: every request is answered as unavailable. */
class UnconfiguredAssistantRuntime implements AssistantRuntime {
  async run(): Promise<AssistantRunOutput> {
    return {
      outcome: "unavailable",
      reply: ASSISTANT_UNAVAILABLE_NOW,
      modelMessages: [],
      unavailableReason: "error",
    };
  }

  async summarize(): Promise<AssistantSummarizeOutput> {
    return {
      outcome: "unavailable",
      reply: ASSISTANT_UNAVAILABLE_NOW,
      unavailableReason: "error",
    };
  }
}

export type ComposedAssistantRuntime = {
  readonly runtime: AssistantRuntime;
  readonly dailyLimit: number;
  /** Model-input token threshold: testing 12 000, every other stage 60 000 (design «Model input»). */
  readonly historyTokenLimit: number;
};

/**
 * The reason the request's cookie gives, read only by the scripted model of a local stage in the
 * test environment: a visitor can forge the cookie, so a hosted stage never reads it.
 */
function scriptedUnavailableReason(
  appEnv: string | undefined,
  hosted: boolean,
  request: Request | undefined,
): AssistantUnavailableReason | undefined {
  if (hosted || appEnv !== "test" || request === undefined) return undefined;

  const prefix = `${SCRIPTED_MODEL_UNAVAILABLE_COOKIE}=`;

  const value = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);

  const reason = unavailableReasonSchema.safeParse(value);

  return reason.success ? reason.data : undefined;
}

type ParsedAssistantEnvironment = z.output<typeof assistantEnvSchema>;

/** Claude through the Anthropic API: the key, the optional base URL, and the model, Haiku by default. */
function anthropicChoice(
  parsed: ParsedAssistantEnvironment,
  apiKey: string,
): AssistantRuntimeChoice {
  return {
    kind: "anthropic",
    apiKey,
    baseURL: parsed.ANTHROPIC_BASE_URL,
    modelId: parsed.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
  };
}

/** Workers AI through the stage's AI binding, with gpt-oss-120b by default. */
function workersAiChoice(
  parsed: ParsedAssistantEnvironment,
  binding: WorkersAiBinding,
): AssistantRuntimeChoice {
  return {
    kind: "workers-ai",
    binding,
    modelId: parsed.WORKERS_AI_MODEL ?? DEFAULT_WORKERS_AI_MODEL,
  };
}

function resolveRuntimeChoice(env: AssistantEnvironment, request?: Request): ResolvedRuntimeChoice {
  const parsed = assistantEnvSchema.parse(env);

  const stage = parsed.DEPLOYMENT_STAGE;
  const hosted = stage === "testing" || stage === "demo" || stage === "production";

  const scripted = {
    kind: "scripted",
    unavailable: scriptedUnavailableReason(parsed.APP_ENV, hosted, request),
  } as const;

  const limits = {
    dailyLimit: parsed.ASSISTANT_DAILY_REQUESTS ?? DEFAULT_DAILY_REQUESTS,
    historyTokenLimit:
      stage === "testing"
        ? ModelInput.TESTING_HISTORY_TOKENS
        : ModelInput.PRODUCTION_HISTORY_TOKENS,
  };

  // Demo runs the deterministic adapter even if a real provider was configured accidentally.
  // Its read-only send never opens the shared guest's conversation.
  if (stage === "demo") return { ...limits, choice: scripted };

  // Other read-only stages refuse all assistant requests.
  if (parsed.READ_ONLY === "true") return { ...limits, choice: { kind: "unconfigured" } };

  if (parsed.ASSISTANT_PROVIDER === "workers-ai") {
    if (!hosted || !parsed.AI) {
      throw new Error(
        "Workers AI is allowed only in the testing and production environments with an AI binding.",
      );
    }

    return { ...limits, choice: workersAiChoice(parsed, parsed.AI) };
  }

  if (parsed.ASSISTANT_PROVIDER === "anthropic") {
    if (!parsed.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is required when ASSISTANT_PROVIDER=anthropic.");
    }

    return { ...limits, choice: anthropicChoice(parsed, parsed.ANTHROPIC_API_KEY) };
  }

  if (parsed.ASSISTANT_PROVIDER === "scripted") {
    if (hosted) throw new Error("The scripted model is allowed only on local stages.");

    return { ...limits, choice: scripted };
  }

  // An Anthropic key wins, so production moves from Workers AI to Anthropic by setting the key
  // alone (owner decision, 2026-12-03).
  if (parsed.ANTHROPIC_API_KEY) {
    return { ...limits, choice: anthropicChoice(parsed, parsed.ANTHROPIC_API_KEY) };
  }

  if (hosted && parsed.AI) {
    return { ...limits, choice: workersAiChoice(parsed, parsed.AI) };
  }

  // Apart from demo, the scripted fake is local only. A hosted stage with no provider says the
  // assistant is unavailable instead of answering with the fake.
  if (hosted) return { ...limits, choice: { kind: "unconfigured" } };

  return { ...limits, choice: scripted };
}

/**
 * Who answers the assistant on this stage: the kind of the choice that `createAssistantRuntime`
 * builds, so the privacy page names the provider that really receives the requests.
 */
export function assistantProviderOf(env: AssistantEnvironment): AssistantProvider {
  try {
    const { choice } = resolveRuntimeChoice(env);

    return choice.kind === "anthropic" && choice.baseURL !== undefined
      ? "anthropic-compatible"
      : choice.kind;
  } catch {
    // A configuration that cannot build a runtime sends nothing to any provider, and the page that
    // describes it must still render (the assistant itself fails on that configuration).
    return "unconfigured";
  }
}

/**
 * Picks the AssistantRuntime adapter from typed environment configuration
 * (design «Assistant loop», CODING_STANDARDS.md «Constructor injection, wired by hand»).
 * Production prefers Anthropic over Workers AI. On the read-only stages, demo always runs
 * the scripted model and testing has no assistant. Only local tests read the failure cookie.
 */
export function createAssistantRuntime(
  env: AssistantEnvironment,
  request?: Request,
  log = new Log(),
): ComposedAssistantRuntime {
  const { choice, ...limits } = resolveRuntimeChoice(env, request);

  switch (choice.kind) {
    case "scripted":
      return {
        runtime:
          choice.unavailable === undefined
            ? new ScriptedAssistantRuntime()
            : ScriptedAssistantRuntime.unavailable(choice.unavailable),
        ...limits,
      };

    case "unconfigured":
      return { runtime: new UnconfiguredAssistantRuntime(), ...limits };

    case "workers-ai": {
      const workersAi = createWorkersAI({ binding: choice.binding });

      return {
        runtime: new AiSdkAssistantRuntime(workersAi(choice.modelId), {}, undefined, log),
        ...limits,
      };
    }

    case "anthropic": {
      const anthropic = createAnthropic({
        apiKey: choice.apiKey,
        baseURL: choice.baseURL,
      });

      return {
        runtime: new AiSdkAssistantRuntime(
          anthropic(choice.modelId),
          ANTHROPIC_SETTINGS,
          undefined,
          log,
        ),
        ...limits,
      };
    }
  }
}

type AssistantOriginChoice =
  | { readonly kind: "unconfigured" }
  | { readonly kind: "client"; readonly settings: AssistantOriginSettings };

function resolveOriginChoice(env: AssistantEnvironment): AssistantOriginChoice {
  const parsed = assistantOriginEnvSchema.safeParse(env);

  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);

  const {
    ASSISTANT_ORIGIN_HOSTNAME: hostname,
    ASSISTANT_ORIGIN_AUDIENCE: audience,
    ASSISTANT_ORIGIN_CLIENT_ID: accessClientId,
    ASSISTANT_ORIGIN_CLIENT_SECRET: accessClientSecret,
    ASSISTANT_ORIGIN_PRIVATE_KEY: privateKey,
  } = parsed.data;

  if (
    hostname === undefined ||
    audience === undefined ||
    accessClientId === undefined ||
    accessClientSecret === undefined ||
    privateKey === undefined
  )
    return { kind: "unconfigured" };

  return {
    kind: "client",
    settings: { hostname, audience, accessClientId, accessClientSecret, privateKey },
  };
}

/**
 * The assistant origin of this stage: the signing client when the stage has its hostname, audience,
 * Access token and key, and otherwise an origin that refuses every read as not configured (local
 * development and the test stage leave it unset). A value that is set and malformed throws.
 */
export function createAssistantOrigin(
  env: AssistantEnvironment,
  log = new Log(),
  requestId?: string,
): AssistantOrigin {
  const choice = resolveOriginChoice(env);

  switch (choice.kind) {
    case "unconfigured":
      return new UnconfiguredAssistantOrigin();

    case "client":
      return new AssistantOriginClient(choice.settings, undefined, log, requestId);
  }
}

/** The discovery reads the catalogue's entries run; the name search of `findConcurso` is optional. */
export type DiscoveryReads = {
  readonly listLotes: ListLotesUseCase;
  readonly getComparison: GetComparisonUseCase;
  readonly getConcurso: GetConcursoUseCase;
  readonly findConcurso?: FindConcursoUseCase;
  /** The data action that gives a lote the company's own categoria; the person's form and the assistant share it. */
  readonly setLoteCategoria?: SetLoteCategoriaUseCase;
};

/**
 * The client of the assistant's alerts: it posts to PostHog only in production, where the project
 * token is set and the alerts e-mail the owner (design «Production monitoring»); elsewhere it logs.
 */
export function createAlertClient(env: AssistantEnvironment, log = new Log()) {
  const parsed = assistantEnvSchema.parse(env);
  const token = parsed.POSTHOG_PROJECT_TOKEN;

  return new PostHogAlertClient(
    parsed.DEPLOYMENT_STAGE === "production" && token ? token : undefined,
    undefined,
    log,
  );
}

/**
 * Builds the web app's ActionCatalogue from its feature action registrations
 * (design «Action catalogue», «Module map»).
 */
export function createActionCatalogue(
  companies: CompanyRepository,
  reads?: DiscoveryReads,
  context?: { readonly comment: CommentUseCase; readonly cite: CiteUseCase },
) {
  const places = PlaceCatalogue.caop2025();
  const updateCompanyProfile = new UpdateCompanyProfileUseCase(companies);

  const discovery = reads
    ? discoveryActions<Company>(
        reads.listLotes,
        places,
        new ChangeViewUseCase({
          listLotes: reads.listLotes,
          getComparison: reads.getComparison,
          getConcurso: reads.getConcurso,
          places,
        }),
      )
    : [];

  const concursoReads = reads?.findConcurso
    ? concursoActions<Company>(reads.getConcurso, reads.findConcurso)
    : [];

  return new ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>([
    ...discovery,
    ...concursoReads,
    ...(context ? contextActions(context.comment, context.cite) : []),
    ...companyActions(updateCompanyProfile),
    ...(reads?.setLoteCategoria ? loteCategoriaActions<Company>(reads.setLoteCategoria) : []),
  ]);
}

/** The company repository on the request's database, for the routes that read the company alone. */
export function createCompanyRepository(database: Database): CompanyRepository {
  return new DrizzleCompanyRepository(database);
}

/** The access repository on the request's database, for the access module's use cases. */
export function createAccessRepository(database: Database): AccessRepository {
  return new DrizzleAccessRepository(database);
}

/** The repositories that the request context reads to check the session: access and company. */
export function createAccessContextRepositories(database: Database) {
  return {
    access: new DrizzleAccessRepository(database),
    company: new DrizzleCompanyRepository(database),
  };
}

/**
 * Wires the web app's use cases for one request: the one place that picks their adapters
 * (CODING_STANDARDS.md «Constructor injection, wired by hand»). Server functions call it with the
 * request's database. The access module's use cases are the exception: they take the access
 * repository that the request context already built to check the session. The assistant's runtime
 * is built only when a request reads `sendMessage`, so a misconfigured provider cannot break the
 * other server functions.
 */
export function createServices(database: Database, env: AssistantEnvironment, request?: Request) {
  const log = requestLog(request);
  const places = PlaceCatalogue.caop2025();
  const companies = new DrizzleCompanyRepository(database);
  const lotes = new DrizzleLoteRepository(database);
  const recolhas = new DrizzleRecolhaRepository(database);
  const conversations = new DrizzleConversationRepository(database);
  const preferences = new DrizzleAssistantPreferenceRepository(database);
  const contexts = new DrizzleContextItemRepository(database);
  const listLotes = new ListLotesUseCase({ lotes, recolhas, places });
  const getComparison = new GetComparisonUseCase({ lotes, places });
  const getConcurso = new GetConcursoUseCase({ lotes, places });
  const findConcurso = new FindConcursoUseCase({ lotes, places, listLotes });
  const findLotes = new FindLotesUseCase({ lotes, places });
  const getCitableConcurso = new GetCitableConcursoUseCase({ lotes, places });

  const cite = new CiteUseCase({
    contexts,
    concursos: getCitableConcurso,
    newId: () => crypto.randomUUID(),
  });

  const setLoteCategoria = new SetLoteCategoriaUseCase({
    lotes,
    categorias: new DrizzleLoteCategoriaRepository(database),
    places,
  });

  const comment = new CommentUseCase({
    contexts,
    findLotes,
    places,
    newId: () => crypto.randomUUID(),
  });

  const getContext = new GetContextUseCase({
    contexts,
    findLotes,
    places,
    concursos: getCitableConcurso,
  });

  const assistantCatalogue = () =>
    createActionCatalogue(
      companies,
      {
        listLotes,
        getComparison,
        getConcurso,
        findConcurso,
        setLoteCategoria,
      },
      { comment, cite },
    );

  return {
    updateCompanyProfile: new UpdateCompanyProfileUseCase(companies),
    listLotes,
    getConcurso,
    setLoteCategoria,
    getComparison,
    getConversation: new GetConversationUseCase({
      conversations,
      preferences,
      contexts,
      contextViews: getContext,
    }),
    setAssistantMode: new SetAssistantModeUseCase(preferences),
    comment,
    cite,
    getContext,
    editContextItem: new EditContextItemUseCase(contexts),
    deleteContextItem: new DeleteContextItemUseCase(contexts),
    clearUnsentContext: new ClearUnsentContextUseCase(contexts),
    revert: new RevertUseCase(conversations),
    newConversation: new NewConversationUseCase(conversations),
    get readOriginConversation() {
      return new ReadOriginConversationUseCase(
        createAssistantOrigin(env, log, request && requestIdOf(request)),
      );
    },
    get sendMessage() {
      const { runtime, dailyLimit, historyTokenLimit } = createAssistantRuntime(env, request, log);

      return new SendMessageUseCase({
        conversations,
        companies,
        preferences,
        contexts,
        comment,
        contextViews: getContext,
        alerts: createAlertClient(env, log),
        log,
        listLotes,
        catalogue: assistantCatalogue(),
        runtime,
        modelInput: new ModelInput(historyTokenLimit),
        dailyLimit,
      });
    },
    get confirmChanges() {
      const { runtime, historyTokenLimit } = createAssistantRuntime(env, undefined, log);

      return new ConfirmChangesUseCase({
        log,
        conversations,
        preferences,
        companies,
        listLotes,
        catalogue: assistantCatalogue(),
        runtime,
        modelInput: new ModelInput(historyTokenLimit),
      });
    },
  };
}
