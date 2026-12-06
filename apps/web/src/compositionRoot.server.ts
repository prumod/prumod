import { createAnthropic } from "@ai-sdk/anthropic";
import type { Database } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import { createWorkersAI, type WorkersAISettings } from "workers-ai-provider";
import { z } from "zod";
import {
  ConfirmChangesUseCase,
  GetConversationUseCase,
  ModelInput,
  ScriptedAssistantRuntime,
  SendMessageUseCase,
  SetAssistantModeUseCase,
  type AssistantRunOutput,
  type AssistantRuntime,
  type AssistantSummarizeOutput,
} from "./pages/discovery/modules/assistant/assistant.js";
import {
  AiSdkAssistantRuntime,
  DrizzleAssistantPreferenceRepository,
  DrizzleConversationRepository,
} from "./pages/discovery/modules/assistant/assistant.server.js";
import { companyActions, UpdateCompanyProfileUseCase } from "./shared/modules/company/company.js";
import {
  ChangeViewUseCase,
  concursoActions,
  discoveryActions,
  FindConcursoUseCase,
  GetComparisonUseCase,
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
import type { Company, CompanyRepository } from "./shared/modules/company/company.js";
import { DrizzleCompanyRepository } from "./shared/modules/company/company.server.js";

const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";
const DEFAULT_WORKERS_AI_MODEL = "@cf/openai/gpt-oss-120b";
const DEFAULT_DAILY_REQUESTS = 20;

type WorkersAiBinding = NonNullable<WorkersAISettings["binding"]>;

const assistantEnvSchema = z.object({
  DEPLOYMENT_STAGE: z.string().optional(),
  APP_ENV: z.string().optional(),
  ASSISTANT_PROVIDER: z.enum(["scripted", "workers-ai", "anthropic"]).optional(),
  ASSISTANT_DAILY_REQUESTS: z.coerce.number().int().min(1).max(1000).optional(),
  ANTHROPIC_API_KEY: z.string().trim().min(1).optional(),
  ANTHROPIC_BASE_URL: z.string().trim().min(1).optional(),
  ANTHROPIC_MODEL: z.string().trim().min(1).optional(),
  WORKERS_AI_MODEL: z.string().trim().min(1).optional(),
  AI: z.custom<WorkersAiBinding>((value) => value !== null && value !== undefined).optional(),
});

export type AssistantEnvironment = z.input<typeof assistantEnvSchema>;

type AssistantRuntimeChoice =
  | { readonly kind: "scripted" }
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
      reply: "O assistente não está disponível agora.",
      modelMessages: [],
      unavailableReason: "error",
    };
  }

  async summarize(): Promise<AssistantSummarizeOutput> {
    return {
      outcome: "unavailable",
      reply: "O assistente não está disponível agora.",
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

function resolveRuntimeChoice(env: AssistantEnvironment): ResolvedRuntimeChoice {
  const parsed = assistantEnvSchema.parse(env);
  const stage = parsed.DEPLOYMENT_STAGE;
  const hosted = stage === "testing" || stage === "production";

  const limits = {
    dailyLimit: parsed.ASSISTANT_DAILY_REQUESTS ?? DEFAULT_DAILY_REQUESTS,
    historyTokenLimit:
      stage === "testing"
        ? ModelInput.TESTING_HISTORY_TOKENS
        : ModelInput.PRODUCTION_HISTORY_TOKENS,
  };

  if (parsed.ASSISTANT_PROVIDER === "workers-ai") {
    if (!hosted || !parsed.AI) {
      throw new Error(
        "Workers AI is allowed only in the testing and production environments with an AI binding.",
      );
    }

    return {
      ...limits,
      choice: {
        kind: "workers-ai",
        binding: parsed.AI,
        modelId: parsed.WORKERS_AI_MODEL ?? DEFAULT_WORKERS_AI_MODEL,
      },
    };
  }

  if (parsed.ASSISTANT_PROVIDER === "anthropic") {
    if (!parsed.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is required when ASSISTANT_PROVIDER=anthropic.");
    }

    return {
      ...limits,
      choice: {
        kind: "anthropic",
        apiKey: parsed.ANTHROPIC_API_KEY,
        baseURL: parsed.ANTHROPIC_BASE_URL,
        modelId: parsed.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
      },
    };
  }

  if (parsed.ASSISTANT_PROVIDER === "scripted") {
    return { ...limits, choice: { kind: "scripted" } };
  }

  // An Anthropic key wins, so production moves from Workers AI to Anthropic by setting the key
  // alone (owner decision, 2026-12-03).
  if (parsed.ANTHROPIC_API_KEY) {
    return {
      ...limits,
      choice: {
        kind: "anthropic",
        apiKey: parsed.ANTHROPIC_API_KEY,
        baseURL: parsed.ANTHROPIC_BASE_URL,
        modelId: parsed.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
      },
    };
  }

  if (hosted && parsed.AI) {
    return {
      ...limits,
      choice: {
        kind: "workers-ai",
        binding: parsed.AI,
        modelId: parsed.WORKERS_AI_MODEL ?? DEFAULT_WORKERS_AI_MODEL,
      },
    };
  }

  // The scripted fake is for local runs and tests. A hosted stage with no provider says the
  // assistant is unavailable instead of answering with the fake.
  if (hosted) return { ...limits, choice: { kind: "unconfigured" } };

  return { ...limits, choice: { kind: "scripted" } };
}

/**
 * Picks the AssistantRuntime adapter from typed environment configuration
 * (design «Assistant loop», CODING_STANDARDS.md «Constructor injection, wired by hand»).
 * On testing and production an Anthropic key is used when present, otherwise the Workers AI
 * binding; Workers AI is refused on every other stage.
 */
export function createAssistantRuntime(env: AssistantEnvironment): ComposedAssistantRuntime {
  const { choice, ...limits } = resolveRuntimeChoice(env);

  switch (choice.kind) {
    case "scripted":
      return { runtime: new ScriptedAssistantRuntime(), ...limits };

    case "unconfigured":
      return { runtime: new UnconfiguredAssistantRuntime(), ...limits };

    case "workers-ai": {
      const workersAi = createWorkersAI({ binding: choice.binding });

      return { runtime: new AiSdkAssistantRuntime(workersAi(choice.modelId)), ...limits };
    }

    case "anthropic": {
      const anthropic = createAnthropic({
        apiKey: choice.apiKey,
        baseURL: choice.baseURL,
      });

      return { runtime: new AiSdkAssistantRuntime(anthropic(choice.modelId)), ...limits };
    }
  }
}

/** The discovery reads the catalogue's entries run; the concurso reads are optional. */
export type DiscoveryReads = {
  readonly listLotes: ListLotesUseCase;
  readonly getComparison: GetComparisonUseCase;
  readonly concursos?: {
    readonly getConcurso: GetConcursoUseCase;
    readonly findConcurso: FindConcursoUseCase;
  };
  /** The data action that gives a lote the company's own categoria; the person's form and the assistant share it. */
  readonly setLoteCategoria?: SetLoteCategoriaUseCase;
};

/**
 * Builds the web app's ActionCatalogue from its feature action registrations
 * (design «Action catalogue», «Module map»).
 */
export function createActionCatalogue(companies: CompanyRepository, reads?: DiscoveryReads) {
  const updateCompanyProfile = new UpdateCompanyProfileUseCase(companies);

  const discovery = reads
    ? discoveryActions<Company>(
        reads.listLotes,
        PlaceCatalogue.caop2025(),
        new ChangeViewUseCase({ listLotes: reads.listLotes, getComparison: reads.getComparison }),
      )
    : [];

  const concursoReads = reads?.concursos
    ? concursoActions<Company>(reads.concursos.getConcurso, reads.concursos.findConcurso)
    : [];

  return new ActionCatalogue<DiscoveryActionContext<Company>, DiscoveryView>([
    ...discovery,
    ...concursoReads,
    ...companyActions(updateCompanyProfile),
    ...(reads?.setLoteCategoria ? loteCategoriaActions<Company>(reads.setLoteCategoria) : []),
  ]);
}

/**
 * Wires the web app's use cases for one request: the one place that picks their adapters
 * (CODING_STANDARDS.md «Constructor injection, wired by hand»). Server functions call it with the
 * request's database. The access module's use cases are the exception: they take the access
 * repository that the request context already built to check the session. The assistant's runtime
 * is built only when a request reads `sendMessage`, so a misconfigured provider cannot break the
 * other server functions.
 */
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

export function createServices(database: Database, env: AssistantEnvironment) {
  const places = PlaceCatalogue.caop2025();
  const companies = new DrizzleCompanyRepository(database);
  const lotes = new DrizzleLoteRepository(database);
  const recolhas = new DrizzleRecolhaRepository(database);
  const conversations = new DrizzleConversationRepository(database);
  const preferences = new DrizzleAssistantPreferenceRepository(database);
  const listLotes = new ListLotesUseCase({ lotes, recolhas, places });
  const getComparison = new GetComparisonUseCase({ lotes, places });
  const getConcurso = new GetConcursoUseCase({ lotes, places });
  const findConcurso = new FindConcursoUseCase({ lotes, places, listLotes });

  const setLoteCategoria = new SetLoteCategoriaUseCase({
    lotes,
    categorias: new DrizzleLoteCategoriaRepository(database),
    places,
  });

  const assistantCatalogue = () =>
    createActionCatalogue(companies, {
      listLotes,
      getComparison,
      concursos: { getConcurso, findConcurso },
      setLoteCategoria,
    });

  return {
    updateCompanyProfile: new UpdateCompanyProfileUseCase(companies),
    listLotes,
    getConcurso,
    setLoteCategoria,
    getComparison,
    getConversation: new GetConversationUseCase(conversations, preferences),
    setAssistantMode: new SetAssistantModeUseCase(preferences),
    get sendMessage() {
      const { runtime, dailyLimit, historyTokenLimit } = createAssistantRuntime(env);

      return new SendMessageUseCase({
        conversations,
        preferences,
        listLotes,
        catalogue: assistantCatalogue(),
        runtime,
        modelInput: new ModelInput(historyTokenLimit),
        dailyLimit,
      });
    },
    get confirmChanges() {
      const { runtime, historyTokenLimit } = createAssistantRuntime(env);

      return new ConfirmChangesUseCase({
        conversations,
        preferences,
        catalogue: assistantCatalogue(),
        runtime,
        modelInput: new ModelInput(historyTokenLimit),
      });
    },
  };
}
