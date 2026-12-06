import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  InMemoryAlertClientSpy,
  InMemoryConversationRepositorySpy,
  ModelInput,
  ScriptedAssistantRuntime,
  SendMessageUseCase,
  type AssistantUnavailableReason,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import {
  createActionCatalogue,
  createAssistantRuntime,
} from "../../../src/compositionRoot.server.js";
import { InMemoryCompanyRepositorySpy } from "../../../src/shared/modules/company/company.js";
import {
  defaultSearch,
  GetComparisonUseCase,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ANA_ID,
  defaultCompany,
  places,
  toCandidateLotes,
  type ConcursoInput,
  type RecordedAnthropicRequest,
  type ScriptedResponder,
} from "../../support/assistantWorld.js";
import { answersEverySearchThenCountsThem } from "../../support/controlledModelResponses.js";
import { winterInstant } from "../../support/discoveryWorld.js";

// Typical tests of the assistant's production runtime (#268): the per-call token log and the
// prompt cache on the wire, and the alert each unavailable reason raises. The model is the
// composition's Anthropic runtime; its HTTP calls reach the controlled model's answers in process
// (a stubbed `fetch`).

const NOW = winterInstant(2, 12, 10, 0);

const company = defaultCompany();

const requestBodySchema = z.looseObject({
  model: z.string().optional(),
  output_config: z.unknown().optional(),
});

type ControlledModel = { readonly requests: RecordedAnthropicRequest[] };

/** Answers the runtime's HTTP calls with `respond`, in process, as the controlled server would. */
function stubModel(respond: ScriptedResponder): ControlledModel {
  const model: ControlledModel = { requests: [] };

  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const request = {
      path: new URL(url).pathname,
      body: requestBodySchema.parse(JSON.parse(String(init?.body))),
    };

    model.requests.push(request);

    return respond(request, model.requests.length);
  });

  return model;
}

function anthropicRuntime() {
  return createAssistantRuntime({
    DEPLOYMENT_STAGE: "test",
    ASSISTANT_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "test-controlled-key",
    ANTHROPIC_BASE_URL: "http://controlled-model.test/v1",
    ANTHROPIC_MODEL: "claude-haiku-5-5",
  });
}

function concursos(count: number): ConcursoInput[] {
  return Array.from({ length: count }, (_, index) => ({
    titulo: `Obra de teste ${index + 1}`,
    texto: "Anúncio público.",
    publicationDate: "2026-12-02",
    distrito: "Leiria",
    concelho: "Leiria",
    freguesia: "União das freguesias de Marrazes e Barosa",
  }));
}

function sendMessage(options: {
  readonly lotes: InMemoryLoteRepositorySpy;
  readonly conversations: InMemoryConversationRepositorySpy;
  readonly runtime: ConstructorParameters<typeof SendMessageUseCase>[0]["runtime"];
  readonly alerts?: InMemoryAlertClientSpy;
}) {
  const listLotes = new ListLotesUseCase({
    lotes: options.lotes,
    recolhas: new InMemoryRecolhaRepositorySpy([]),
    places,
  });

  return new SendMessageUseCase({
    conversations: options.conversations,
    alerts: options.alerts ?? new InMemoryAlertClientSpy(),
    listLotes,
    catalogue: createActionCatalogue(new InMemoryCompanyRepositorySpy([company]), {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes: options.lotes, places }),
    }),
    runtime: options.runtime,
    modelInput: new ModelInput(ModelInput.PRODUCTION_HISTORY_TOKENS),
  });
}

const context = { company, actor: { kind: "person" as const, userId: ANA_ID }, now: NOW };

const ModelCallLog = z.strictObject({
  event: z.literal("assistant_model_call"),
  call: z.enum(["run", "summarize"]),
  inputTokens: z.number().nullable(),
  cachedInputTokens: z.number().nullable(),
  cacheWriteTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the production model runtime", () => {
  it("caches the prefix and the history, asks for low effort, and logs each call's tokens", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => {});

    // The second call reads the prefix the first one wrote.
    const model = stubModel(
      answersEverySearchThenCountsThem(1, (call) =>
        call === 1
          ? { input_tokens: 40, output_tokens: 20, cache_creation_input_tokens: 1_800 }
          : { input_tokens: 60, output_tokens: 20, cache_read_input_tokens: 1_800 },
      ),
    );

    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(2))),
      conversations: new InMemoryConversationRepositorySpy(),
      runtime: anthropicRuntime().runtime,
    }).execute(context, { text: "o que há hoje?", view: defaultSearch, position: 1 });

    // result verification
    expect(sent.isOk).toBe(true);

    const bodies = model.requests.map((request) => JSON.stringify(request.body));

    // communication verification
    expect(model.requests.map((request) => request.body.output_config)).toEqual([
      { effort: "low" },
      { effort: "low" },
    ]);
    // The instructions and the last message of the request each end a cached prefix.
    expect(bodies.map((body) => body.split('"cache_control"').length - 1)).toEqual([2, 2]);

    const lines = logged.mock.calls.map(([line]) => ModelCallLog.parse(JSON.parse(String(line))));

    expect(lines).toEqual([
      {
        event: "assistant_model_call",
        call: "run",
        inputTokens: 1_840,
        cachedInputTokens: 0,
        cacheWriteTokens: 1_800,
        outputTokens: 20,
      },
      {
        event: "assistant_model_call",
        call: "run",
        inputTokens: 1_860,
        cachedInputTokens: 1_800,
        cacheWriteTokens: 0,
        outputTokens: 20,
      },
    ]);
  });
});

describe("an unavailable model", () => {
  it.each<[AssistantUnavailableReason, readonly string[]]>([
    ["spendLimit", ["assistant_spend_limit_reached"]],
    ["error", ["assistant_model_failed"]],
    ["dailyLimit", []],
  ])("for %s raises %j and stores nothing", async (reason, alertsSent) => {
    const alerts = new InMemoryAlertClientSpy();
    const conversations = new InMemoryConversationRepositorySpy();

    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy([]),
      conversations,
      runtime: ScriptedAssistantRuntime.unavailable(reason, () => NOW),
      alerts,
    }).execute(context, { text: "o que há hoje?", view: defaultSearch, position: 1 });

    // communication verification
    expect(sent.isOk).toBe(false);
    expect(alerts.sent).toEqual(alertsSent);
    expect((await conversations.load(company.id, ANA_ID, "2026-12-02")).messages).toEqual([]);
  });
});
