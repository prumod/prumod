import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  GuardedTools,
  InMemoryAlertClientSpy,
  InMemoryAssistantPreferenceRepositorySpy,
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
  GetConcursoUseCase,
  InMemoryLoteRepositorySpy,
  InMemoryRecolhaRepositorySpy,
  ListLotesUseCase,
  DiscoveryView,
  viewDtoOf,
  type PublicLoteReadModel,
} from "../../../src/shared/modules/discovery/discovery.js";
import {
  ANA_ID,
  contextDependencies,
  defaultCompany,
  places,
  toCandidateLotes,
  type ConcursoInput,
  type RecordedAnthropicRequest,
  type ScriptedResponder,
} from "../../support/assistantWorld.js";
import {
  answersEverySearchThenCountsThem,
  message,
  providerError,
} from "../../support/controlledModelResponses.js";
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

const blockSchema = z.looseObject({
  type: z.string(),
  id: z.string().optional(),
  tool_use_id: z.string().optional(),
  cache_control: z.unknown().optional(),
});

const messagesBodySchema = z.looseObject({
  tools: z
    .array(z.looseObject({ name: z.string(), cache_control: z.unknown().optional() }))
    .optional(),
  tool_choice: z.looseObject({ type: z.string() }).optional(),
  system: z.array(z.looseObject({ cache_control: z.unknown().optional() })).optional(),
  messages: z.array(
    z.looseObject({
      role: z.string(),
      content: z.union([z.string().transform(() => []), z.array(blockSchema)]),
    }),
  ),
});

type MessagesBody = z.infer<typeof messagesBodySchema>;

function messagesBody(request: RecordedAnthropicRequest): MessagesBody {
  return messagesBodySchema.parse(request.body);
}

/**
 * What the Messages API refuses with HTTP 400 that a stored history could hold: a `tool_use` with
 * no `tool_result` in the next message, or tool blocks in a request that declares no tools.
 */
function refusedHistory(body: MessagesBody): string | null {
  const blocks = body.messages.flatMap((each) => each.content);

  if (blocks.some((block) => block.type === "tool_use") && (body.tools ?? []).length === 0) {
    return "Requests which include `tool_use` or `tool_result` blocks must define tools.";
  }

  const orphan = body.messages.some((each, index) => {
    const uses = each.content.filter((block) => block.type === "tool_use");
    const next = body.messages[index + 1]?.content ?? [];

    return uses.some(
      (use) => !next.some((block) => block.type === "tool_result" && block.tool_use_id === use.id),
    );
  });

  return orphan
    ? "`tool_use` ids were found without `tool_result` blocks immediately after."
    : null;
}

type ControlledModel = { readonly requests: RecordedAnthropicRequest[] };

/**
 * Answers the runtime's HTTP calls with `respond`, in process, as the controlled server would. Like
 * the Messages API, it refuses a request whose history it cannot read.
 */
function stubModel(respond: ScriptedResponder): ControlledModel {
  const model: ControlledModel = { requests: [] };

  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const request = {
      path: new URL(url).pathname,
      body: requestBodySchema.parse(JSON.parse(String(init?.body))),
    };

    model.requests.push(request);

    const refused = refusedHistory(messagesBody(request));

    if (refused !== null) return providerError(400, "invalid_request_error", refused);

    return respond(request, model.requests.length);
  });

  return model;
}

/** Where `cache_control` sits among the instructions, the tools and the messages («system.0»). */
function cacheControlPaths(request: RecordedAnthropicRequest): string[] {
  const body = messagesBody(request);
  const marked = (block: { readonly cache_control?: unknown }) => block.cache_control !== undefined;

  return [
    ...(body.system ?? []).flatMap((block, index) => (marked(block) ? [`system.${index}`] : [])),
    ...(body.tools ?? []).flatMap((each, index) => (marked(each) ? [`tools.${index}`] : [])),
    ...body.messages.flatMap((each, index) =>
      each.content.flatMap((block, at) =>
        marked(block) ? [`messages.${index}.content.${at}`] : [],
      ),
    ),
  ];
}

/** The text of every tool result the model read in `request`. */
function toolResultsRead(request: RecordedAnthropicRequest): string[] {
  return messagesBody(request)
    .messages.flatMap((each) => each.content)
    .filter((block) => block.type === "tool_result")
    .map((block) => JSON.stringify(block));
}

const validSearch = { publicationDate: { from: "2026-12-02", to: "2026-12-02" } };

/** A model that asks for one search per step until the request forbids tools, then writes `last`. */
function searchesUntilToolsAreOff(last: string): ScriptedResponder {
  return (request, call) =>
    messagesBody(request).tool_choice?.type === "none"
      ? message([{ type: "text", text: last }], "end_turn")
      : message(
          [{ type: "tool_use", id: `toolu_${call}`, name: "searchLotes", input: validSearch }],
          "tool_use",
        );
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
  readonly subrequestLimit?: number;
}) {
  const listLotes = new ListLotesUseCase({
    lotes: options.lotes,
    recolhas: new InMemoryRecolhaRepositorySpy([]),
    places,
  });

  const companies = new InMemoryCompanyRepositorySpy([company]);

  return new SendMessageUseCase({
    ...contextDependencies(options.lotes),
    conversations: options.conversations,
    preferences: new InMemoryAssistantPreferenceRepositorySpy(),
    alerts: options.alerts ?? new InMemoryAlertClientSpy(),
    listLotes,
    companies,
    catalogue: createActionCatalogue(companies, {
      listLotes,
      getComparison: new GetComparisonUseCase({ lotes: options.lotes, places }),
      getConcurso: new GetConcursoUseCase({ lotes: options.lotes, places }),
    }),
    runtime: options.runtime,
    modelInput: new ModelInput(ModelInput.PRODUCTION_HISTORY_TOKENS),
    subrequestLimit: options.subrequestLimit,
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
    }).execute(context, {
      text: "o que há hoje?",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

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

    // Exactly there: on the instructions and on the last block of the person's current turn (the
    // last message the request brought), never on the tools, the earlier history or the run's own
    // tool calls and results.
    for (const request of model.requests) {
      const { messages } = messagesBody(request);

      const turn = messages.findLastIndex(
        (each) =>
          each.role === "user" && each.content.every((block) => block.type !== "tool_result"),
      );

      const lastBlock = (messages[turn]?.content.length ?? 0) - 1;

      expect(cacheControlPaths(request)).toEqual([
        "system.0",
        `messages.${turn}.content.${lastBlock}`,
      ]);
    }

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
    }).execute(context, {
      text: "o que há hoje?",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // communication verification
    expect(sent.isOk).toBe(false);
    expect(alerts.sent).toEqual(alertsSent);
    expect((await conversations.load(company.id, ANA_ID, "2026-12-02")).messages).toEqual([]);
  });
});

describe("a model runtime that throws", () => {
  it("raises the model alert and stores nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const alerts = new InMemoryAlertClientSpy();
    const conversations = new InMemoryConversationRepositorySpy();

    const throwing = new ScriptedAssistantRuntime(async () => {
      throw new Error("unexpected");
    });

    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy([]),
      conversations,
      runtime: throwing,
      alerts,
    }).execute(context, {
      text: "o que há hoje?",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // communication verification
    expect(sent.isOk).toBe(false);
    expect(alerts.sent).toEqual(["assistant_model_failed"]);
    expect((await conversations.load(company.id, ANA_ID, "2026-12-02")).messages).toEqual([]);
  });

  it("raises no alert when the person cancelled the request", async () => {
    const alerts = new InMemoryAlertClientSpy();
    const controller = new AbortController();

    const cancelled = new ScriptedAssistantRuntime(async () => {
      controller.abort();

      throw new Error("aborted");
    });

    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy([]),
      conversations: new InMemoryConversationRepositorySpy(),
      runtime: cancelled,
      alerts,
    }).execute(
      context,
      { text: "o que há hoje?", view: viewDtoOf(DiscoveryView.initial()), position: 1 },
      controller.signal,
    );

    // communication verification
    expect(sent.isOk).toBe(false);
    expect(alerts.sent).toEqual([]);
  });
});

describe("a tool call the model makes", () => {
  it("that fails unexpectedly shows its error to neither the model nor the person, and raises the alert", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    const lotes = new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(1)));
    const findCandidates = lotes.findCandidates.bind(lotes);
    let queries = 0;

    // The turn block's listing reads the lotes; the tool's search then loses the database.
    vi.spyOn(lotes, "findCandidates").mockImplementation(async (...args) => {
      queries += 1;

      if (queries > 1) throw new Error("connect ECONNREFUSED postgres://web:hunter2@db/prumod");

      return findCandidates(...args);
    });

    const model = stubModel((request, call) =>
      call === 1
        ? message(
            [{ type: "tool_use", id: "toolu_1", name: "searchLotes", input: validSearch }],
            "tool_use",
          )
        : message(
            [{ type: "text", text: `Li: ${toolResultsRead(request).join(" ")}` }],
            "end_turn",
          ),
    );

    const alerts = new InMemoryAlertClientSpy();

    const sent = await sendMessage({
      lotes,
      conversations: new InMemoryConversationRepositorySpy(),
      runtime: anthropicRuntime().runtime,
      alerts,
    }).execute(context, {
      text: "o que há hoje?",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // communication verification
    expect(model.requests.map((request) => JSON.stringify(request.body))).not.toEqual(
      expect.arrayContaining([expect.stringContaining("hunter2")]),
    );
    expect(alerts.sent).toEqual(["assistant_model_failed"]);
    // result verification
    expect(sent.isOk).toBe(false);
    expect(sent.isOk ? null : sent.error.message).toBe("O assistente não está disponível agora.");
  });

  it("to an unknown tool or with invalid input is refused as a step, and the stored history stays readable", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});

    const model = stubModel((request) => {
      const { messages } = messagesBody(request);

      if (messages.length === 1) {
        return message(
          [
            { type: "tool_use", id: "toolu_unknown", name: "apagarTudo", input: {} },
            {
              type: "tool_use",
              id: "toolu_invalid",
              name: "searchLotes",
              input: { distanceKm: "muito" },
            },
            { type: "tool_use", id: "toolu_valid", name: "searchLotes", input: validSearch },
          ],
          "tool_use",
        );
      }

      return message([{ type: "text", text: `Resposta ${messages.length}.` }], "end_turn");
    });

    const conversations = new InMemoryConversationRepositorySpy();

    const useCase = sendMessage({
      lotes: new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(1))),
      conversations,
      runtime: anthropicRuntime().runtime,
    });

    const first = await useCase.execute(context, {
      text: "o que há hoje?",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    const second = await useCase.execute(context, {
      text: "e amanhã?",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 2,
    });

    // result verification
    if (!first.isOk) throw new Error(first.error.message);

    expect(first.value.message.steps).toMatchObject([
      { action: "apagarTudo", outcome: "refused", reason: "notFound" },
      { action: "searchLotes", outcome: "refused", reason: "invalidInput" },
      { action: "searchLotes", outcome: "applied" },
    ]);
    expect(second.isOk).toBe(true);

    // communication verification: the model read Prumod's refusals, never the framework's errors.
    const read = model.requests.flatMap(toolResultsRead).join("\n");

    expect(read).toContain("Ação desconhecida: apagarTudo.");
    expect(read).toContain("Os argumentos fornecidos para a ação são inválidos.");
    expect(read).not.toMatch(/Model tried to call|Invalid input for tool|validation/i);
  });

  it("that the framework rejects counts as a tool that ran: a later overload is not retried", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    const model = stubModel((_request, call) =>
      call === 1
        ? message(
            [{ type: "tool_use", id: "toolu_unknown", name: "apagarTudo", input: {} }],
            "tool_use",
          )
        : providerError(529, "overloaded_error", "Overloaded"),
    );

    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy([]),
      conversations: new InMemoryConversationRepositorySpy(),
      runtime: anthropicRuntime().runtime,
    }).execute(context, {
      text: "o que há hoje?",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // communication verification
    expect(model.requests).toHaveLength(2);
    // result verification
    expect(sent.isOk ? sent.value.message.outcome : sent.error.message).toBe("unavailable");
  });
});

describe("the end of a request's tool calls", () => {
  it("stops tool calls once refused calls spend the subrequest budget down to the reserve", () => {
    // Each refused call pays for the model call that reads it; 3 stay reserved, so 7 fill 10.
    const lotes = new InMemoryLoteRepositorySpy([]);

    const listLotes = new ListLotesUseCase({
      lotes,
      recolhas: new InMemoryRecolhaRepositorySpy([]),
      places,
    });

    const tools = new GuardedTools({
      catalogue: createActionCatalogue(new InMemoryCompanyRepositorySpy([company]), {
        listLotes,
        getComparison: new GetComparisonUseCase({ lotes, places }),
        getConcurso: new GetConcursoUseCase({ lotes, places }),
      }),
      context,
      subrequestLimit: 10,
    });

    for (let call = 0; call < 7; call += 1) tools.reject("naoExiste", {});

    expect(tools.limitRefused()).toBe(true);
  });

  describe("the subrequests a confirmation spends outside a tool call", () => {
    // The limit is 10 and 3 stay reserved: the budget is spent once 7 are.
    function toolsSpending(spent: number) {
      const lotes = new InMemoryLoteRepositorySpy([]);

      const listLotes = new ListLotesUseCase({
        lotes,
        recolhas: new InMemoryRecolhaRepositorySpy([]),
        places,
      });

      return new GuardedTools({
        catalogue: createActionCatalogue(new InMemoryCompanyRepositorySpy([company]), {
          listLotes,
          getComparison: new GetComparisonUseCase({ lotes, places }),
          getConcurso: new GetConcursoUseCase({ lotes, places }),
        }),
        context,
        subrequestLimit: 10,
        subrequestsSpent: spent,
      });
    }

    it.each([
      ["reading the company again", (tools: GuardedTools) => tools.useCompany(company), 6],
      ["counting a call of the loop", (tools: GuardedTools) => tools.spend(2), 5],
      [
        "preparing a confirmed change",
        (tools: GuardedTools) => tools.prepare("updateCompanyProfile", { name: "Novo nome" }),
        4,
      ],
    ] as const)("stops tool calls once %s reaches the reserve", async (_name, spend, before) => {
      const tools = toolsSpending(before);

      expect(tools.limitRefused()).toBe(false);

      await spend(tools);

      // result verification
      expect(tools.limitRefused()).toBe(true);
      expect(tools.remainingActions()).toBe(0);
      expect(tools.exhaustedBy()).toBe("subrequestLimit");
    });

    it("keeps its tool calls while the spending leaves more than the reserve", async () => {
      const tools = toolsSpending(0);

      tools.useCompany(company);
      tools.spend(2);
      await tools.prepare("updateCompanyProfile", { name: "Novo nome" });

      // result verification: 1 + 2 + 3 = 6, and 6 + 3 < 10
      expect(tools.limitRefused()).toBe(false);
    });
  });

  it("once the subrequest budget is spent, asks for one reply with the same tools and no tool calls", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});

    const model = stubModel(searchesUntilToolsAreOff("Fiz o que pude."));

    // 10 before the loop; each search takes 3 and 3 stay reserved: two searches fit in 20.
    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(1))),
      conversations: new InMemoryConversationRepositorySpy(),
      runtime: anthropicRuntime().runtime,
      subrequestLimit: 20,
    }).execute(context, {
      text: "pesquisa várias vezes",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // result verification
    if (!sent.isOk) throw new Error(sent.error.message);

    expect(sent.value.message.steps.map((step) => step.outcome)).toEqual([
      "applied",
      "applied",
      "refused",
    ]);
    expect(sent.value.message.reply).toBe("Fiz o que pude.");

    // communication verification
    const bodies = model.requests.map(messagesBody);

    expect(bodies).toHaveLength(4);
    expect(bodies.map((body) => body.tool_choice?.type ?? "auto")).toEqual([
      "auto",
      "auto",
      "auto",
      "none",
    ]);
    expect(bodies.at(-1)?.tools).toEqual(bodies[0]?.tools);
  });

  it("after the 10 actions and a refused 11th, an overloaded final reply is not retried and raises the alert", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    const searches = searchesUntilToolsAreOff("");

    const model = stubModel((request, call) =>
      messagesBody(request).tool_choice?.type === "none"
        ? providerError(529, "overloaded_error", "Overloaded")
        : searches(request, call),
    );

    const alerts = new InMemoryAlertClientSpy();

    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(1))),
      conversations: new InMemoryConversationRepositorySpy(),
      runtime: anthropicRuntime().runtime,
      alerts,
    }).execute(context, {
      text: "pesquisa várias vezes",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // result verification
    if (!sent.isOk) throw new Error(sent.error.message);

    expect(sent.value.message.outcome).toBe("unavailable");
    expect(sent.value.message.reply).toBe("O assistente não está disponível agora.");
    // 10 searches ran; the 11th was refused before the final reply.
    expect(sent.value.message.steps.map((step) => step.outcome)).toEqual([
      ...Array.from({ length: 10 }, () => "applied"),
      "refused",
    ]);
    // communication verification
    expect(alerts.sent).toEqual(["assistant_model_failed"]);
    expect(
      model.requests.filter((request) => messagesBody(request).tool_choice?.type === "none"),
    ).toHaveLength(1);
  });

  // Spec review A MED 2: the reply says which limit ended the request, what ran, and what the limit
  // left undone. 11 subrequests go before the loop; a search takes 3 and 3 stay reserved, so a limit
  // of 20 runs 2 searches and refuses the 3rd.
  it.each([
    [
      undefined,
      "Fiz 10 ações, que os passos acima mostram. Atingi o limite de 10 ações neste pedido, por isso 1 ação pedida ficou por fazer, e com ela o resto do pedido.",
    ],
    [
      20,
      "Fiz 2 ações, que os passos acima mostram. Atingi o limite de pedidos externos neste pedido, por isso 1 ação pedida ficou por fazer, e com ela o resto do pedido.",
    ],
  ])(
    "with subrequest limit %s and an empty final reply, says which limit ended it, what ran and what was left",
    async (subrequestLimit, reply) => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      stubModel(searchesUntilToolsAreOff(""));

      const sent = await sendMessage({
        lotes: new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(1))),
        conversations: new InMemoryConversationRepositorySpy(),
        runtime: anthropicRuntime().runtime,
        subrequestLimit,
      }).execute(context, {
        text: "pesquisa várias vezes",
        view: viewDtoOf(DiscoveryView.initial()),
        position: 1,
      });

      // result verification
      expect(sent.isOk ? sent.value.message.reply : sent.error.message).toBe(reply);
    },
  );

  it("with the 10 actions spent, no call refused and an empty final reply, says that no more action ran", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    stubModel((request, call) =>
      toolResultsRead(request).length < 10
        ? message(
            [{ type: "tool_use", id: `toolu_${call}`, name: "searchLotes", input: validSearch }],
            "tool_use",
          )
        : message([{ type: "text", text: "" }], "end_turn"),
    );

    const sent = await sendMessage({
      lotes: new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(1))),
      conversations: new InMemoryConversationRepositorySpy(),
      runtime: anthropicRuntime().runtime,
    }).execute(context, {
      text: "pesquisa várias vezes",
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // result verification
    expect(sent.isOk ? sent.value.message.reply : sent.error.message).toBe(
      "Fiz 10 ações, que os passos acima mostram. Atingi o limite de 10 ações neste pedido, por isso não fiz mais nenhuma ação, e o que faltava do pedido ficou por fazer.",
    );
  });

  it.each([
    [[], "applied"],
    [["5d3c1b0e-8a4f-4c2e-9b7d-1f6a2e3c4d5e"], "refused"],
  ])(
    "counts the turn block's entidade lookup (entidades %j) in the subrequest budget",
    async (entidadeIds, outcome) => {
      vi.spyOn(console, "log").mockImplementation(() => {});

      stubModel((request) =>
        toolResultsRead(request).length === 0
          ? message(
              [{ type: "tool_use", id: "toolu_1", name: "searchLotes", input: validSearch }],
              "tool_use",
            )
          : message([{ type: "text", text: "Feito." }], "end_turn"),
      );

      // 11 before the loop (the person's mode is one), plus the entidade lookup; a search takes 3 and 3
      // stay reserved.
      const sent = await sendMessage({
        lotes: new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(1))),
        conversations: new InMemoryConversationRepositorySpy(),
        runtime: anthropicRuntime().runtime,
        subrequestLimit: 17,
      }).execute(context, {
        text: "o que há hoje?",
        view: viewDtoOf(DiscoveryView.make({ ...defaultSearch, entidadeIds })),
        position: 1,
      });

      // result verification
      expect(sent.isOk ? sent.value.message.steps.map((step) => step.outcome) : []).toEqual([
        outcome,
      ]);
    },
  );
});

describe("the subrequest budget of a view action", () => {
  const forgedEntidade = "00000000-0000-4000-8000-000000000001";

  /** A view that makes a listing as dear as it gets: a bounded date range and a chosen entidade. */
  const dearView = DiscoveryView.make({
    ...defaultSearch,
    publicationDate: { from: "2026-12-02", to: "2026-12-02" },
    entidadeIds: [forgedEntidade],
  });

  function guardOver(
    lotes: InMemoryLoteRepositorySpy,
    recolhas: InMemoryRecolhaRepositorySpy,
    view: DiscoveryView = dearView,
  ) {
    const listLotes = new ListLotesUseCase({ lotes, recolhas, places });

    return new GuardedTools({
      catalogue: createActionCatalogue(new InMemoryCompanyRepositorySpy([company]), {
        listLotes,
        getComparison: new GetComparisonUseCase({ lotes, places }),
        getConcurso: new GetConcursoUseCase({ lotes, places }),
      }),
      context,
      view,
      allowedKinds: ["read", "view"],
    });
  }

  it.each([
    ["setFilters", () => ({ publicationDate: { from: "2026-12-03", to: "2026-12-03" } })],
    ["setFilters", () => ({ entidades: ["Município de teste"] })],
    ["filterByPlaces", () => ({ places: ["concelho de Leiria"] })],
    ["setSort", () => ({ sort: "deadline" })],
    ["clearFilters", () => ({})],
    ["openConcurso", (found: PublicLoteReadModel[]) => ({ concursoId: found[0]!.concurso.id })],
    [
      "selectLotes",
      (found: PublicLoteReadModel[]) => ({ loteIds: [found[0]!.id], mode: "replace" }),
    ],
    ["compareLotes", (found: PublicLoteReadModel[]) => ({ loteIds: found.map((lote) => lote.id) })],
  ])("counts the queries that «%s» makes on a dear view", async (name, inputOf) => {
    const candidates = toCandidateLotes(concursos(2));
    const lotes = new InMemoryLoteRepositorySpy(candidates);
    const recolhas = new InMemoryRecolhaRepositorySpy([]);
    const tools = guardOver(lotes, recolhas);

    await tools.call(name, inputOf(candidates));

    // The model call that reads the result is one more.
    const made = lotes.calls.length + recolhas.calls.length + 1;

    // result verification
    expect(tools.subrequests()).toBeGreaterThanOrEqual(made);
  });

  it.each([
    [
      "closeConcurso",
      (found: PublicLoteReadModel[]) => DiscoveryView.openConcurso(dearView, found[0]!.concurso.id),
      {},
    ],
    [
      "closeComparison",
      (found: PublicLoteReadModel[]) =>
        DiscoveryView.withComparison(
          dearView,
          found.map((lote) => lote.id),
        ),
      {},
    ],
    ["clearSelection", () => dearView, { target: "lotes" }],
    ["openScreen", () => dearView, { screen: "empresa" }],
  ])("makes no query for «%s», which only changes the view", async (name, viewOf, input) => {
    const candidates = toCandidateLotes(concursos(2));
    const lotes = new InMemoryLoteRepositorySpy(candidates);
    const recolhas = new InMemoryRecolhaRepositorySpy([]);
    const tools = guardOver(lotes, recolhas, viewOf(candidates));

    const { step } = await tools.call(name, input);

    // result verification
    expect(step.outcome).toBe("applied");
    expect(lotes.calls).toHaveLength(0);
    expect(recolhas.calls).toHaveLength(0);
  });

  it("never lets ten setFilters calls make more subrequests than the guard counted", async () => {
    const lotes = new InMemoryLoteRepositorySpy(toCandidateLotes(concursos(2)));
    const recolhas = new InMemoryRecolhaRepositorySpy([]);
    const tools = guardOver(lotes, recolhas);

    for (let day = 1; day <= 10; day += 1) {
      const date = `2026-12-${String(day + 2).padStart(2, "0")}`;

      await tools.call("setFilters", { publicationDate: { from: date, to: date } });
    }

    const made = lotes.calls.length + recolhas.calls.length + tools.steps().length;

    // result verification
    expect(tools.subrequests()).toBeGreaterThanOrEqual(made);
    expect(tools.subrequests() + 3).toBeLessThanOrEqual(50);
  });
});
