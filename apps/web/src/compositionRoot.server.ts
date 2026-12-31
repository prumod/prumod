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
  InMemoryContextItemRepositorySpy,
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
  MAX_OUTPUT_TOKENS,
  SUMMARY_MAX_OUTPUT_TOKENS,
  AssistantOriginClient,
  type AssistantOriginSettings,
  DrizzleAssistantPreferenceRepository,
  DrizzleContextItemRepository,
  type AiSdkModelSettings,
  DrizzleConversationRepository,
  PostHogAlertClient,
} from "./pages/discovery/modules/assistant/assistant.server.js";
import {
  companyActions,
  InMemoryCompanyRepositorySpy,
  UpdateCompanyProfileUseCase,
} from "./shared/modules/company/company.js";
import {
  ChangeViewUseCase,
  concursoActions,
  discoveryActions,
  FindConcursoUseCase,
  FindLotesUseCase,
  GetComparisonUseCase,
  GetCitableConcursoUseCase,
  GetConcursoUseCase,
  InMemoryLoteCategoriaRepositorySpy,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  loteCategoriaActions,
  SetLoteCategoriaUseCase,
  type ConcursoReadModel,
  type DiscoveryActionContext,
  type DiscoveryView,
  type PublicLoteReadModel,
  type RecolhaReadModel,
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

const ANTHROPIC_SETTINGS: AiSdkModelSettings = {
  callOptions: { anthropic: { effort: "low" } },
  cacheBreakpoint: { anthropic: { cacheControl: { type: "ephemeral" } } },
};

export const PRODUCTION_ASSISTANT_MODEL = {
  modelId: DEFAULT_ANTHROPIC_MODEL,
  maxOutputTokens: MAX_OUTPUT_TOKENS,
  summaryMaxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
  callOptions: JSON.stringify(ANTHROPIC_SETTINGS.callOptions),
};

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

const optionalText = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value.trim() === "" ? undefined : value.trim()));

const originHostnameMessage = "ASSISTANT_ORIGIN_HOSTNAME must be a hostname.";
const originPrivateKeyMessage = "ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM private key.";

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
  readonly historyTokenLimit: number;
};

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

  if (stage === "demo") return { ...limits, choice: scripted };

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

  if (parsed.ANTHROPIC_API_KEY) {
    return { ...limits, choice: anthropicChoice(parsed, parsed.ANTHROPIC_API_KEY) };
  }

  if (hosted && parsed.AI) {
    return { ...limits, choice: workersAiChoice(parsed, parsed.AI) };
  }

  if (hosted) return { ...limits, choice: { kind: "unconfigured" } };

  return { ...limits, choice: scripted };
}

export function assistantProviderOf(env: AssistantEnvironment): AssistantProvider {
  try {
    const { choice } = resolveRuntimeChoice(env);

    return choice.kind === "anthropic" && choice.baseURL !== undefined
      ? "anthropic-compatible"
      : choice.kind;
  } catch {
    return "unconfigured";
  }
}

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

export type DiscoveryReads = {
  readonly listLotes: ListLotesUseCase;
  readonly getComparison: GetComparisonUseCase;
  readonly getConcurso: GetConcursoUseCase;
  readonly findConcurso?: FindConcursoUseCase;
  readonly setLoteCategoria?: SetLoteCategoriaUseCase;
};

export function createAlertClient(env: AssistantEnvironment, log = new Log()) {
  const parsed = assistantEnvSchema.parse(env);
  const token = parsed.POSTHOG_PROJECT_TOKEN;

  return new PostHogAlertClient(
    parsed.DEPLOYMENT_STAGE === "production" && token ? token : undefined,
    undefined,
    log,
  );
}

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

export type EvaluationData = {
  readonly company: Company;
  readonly lotes: readonly PublicLoteReadModel[];
  readonly concursos: readonly ConcursoReadModel[];
  readonly recolhas: readonly RecolhaReadModel[];
};

export function createEvaluationServices(data: EvaluationData) {
  const places = PlaceCatalogue.caop2025();
  const companies = new InMemoryCompanyRepositorySpy([data.company]);
  const categorias = new InMemoryLoteCategoriaRepositorySpy();
  const lotes = new InMemoryLoteRepositorySpy(data.lotes, data.concursos, categorias);
  const contexts = new InMemoryContextItemRepositorySpy();

  const listLotes = new ListLotesUseCase({
    lotes,
    recolhas: new InMemoryRecolhaRepositorySpy(data.recolhas),
    places,
  });

  const findLotes = new FindLotesUseCase({ lotes, places });

  const cite = new CiteUseCase({
    contexts,
    concursos: new GetCitableConcursoUseCase({ lotes, places }),
    newId: () => crypto.randomUUID(),
  });

  const comment = new CommentUseCase({
    contexts,
    findLotes,
    places,
    newId: () => crypto.randomUUID(),
  });

  const catalogue = createActionCatalogue(
    companies,
    {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes, places }),
      findConcurso: new FindConcursoUseCase({ lotes, places, listLotes }),
      setLoteCategoria: new SetLoteCategoriaUseCase({ lotes, categorias, places }),
    },
    { comment, cite },
  );

  return { catalogue, listLotes };
}

export function createCompanyRepository(database: Database): CompanyRepository {
  return new DrizzleCompanyRepository(database);
}

export function createAccessRepository(database: Database): AccessRepository {
  return new DrizzleAccessRepository(database);
}

export function createAccessContextRepositories(database: Database) {
  return {
    access: new DrizzleAccessRepository(database),
    company: new DrizzleCompanyRepository(database),
  };
}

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
