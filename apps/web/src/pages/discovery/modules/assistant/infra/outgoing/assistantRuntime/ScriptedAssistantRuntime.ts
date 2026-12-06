import { z } from "zod";
import type { ActionInputPayload } from "../../../../../../../shared/actions/actions.js";
import type {
  AssistantRunRequest,
  AssistantRunOutput,
  AssistantRuntime,
  AssistantSummarizeRequest,
  AssistantSummarizeOutput,
  AssistantUnavailableReason,
} from "./assistant.runtime.js";
import { unavailableReply } from "./providerUnavailability.js";
import type { AssistantModelMessage } from "../../../domain/conversation.js";

export type ScriptedRunHandler = (request: AssistantRunRequest) => Promise<AssistantRunOutput>;

export type ScriptedSummarizeHandler = (
  request: AssistantSummarizeRequest,
) => Promise<AssistantSummarizeOutput>;

/** What the scripted runtime answers when it is asked to summarise a conversation. */
export const SCRIPTED_SUMMARY_TEXT = "Resumo fixo da conversa anterior.";

async function defaultScriptedSummarizeHandler(): Promise<AssistantSummarizeOutput> {
  return { outcome: "completed", text: SCRIPTED_SUMMARY_TEXT };
}

const summaryResultSchema = z.object({
  totalConcursos: z.number(),
  totalLotes: z.number(),
  effectiveDistanceKm: z.number(),
  companyRadiusKm: z.number(),
  limitedToRadius: z.boolean(),
  concursos: z.array(
    z.object({
      titulo: z.string(),
      estado: z.string(),
      prazoEntrega: z.string().nullable(),
      lotes: z.array(
        z.object({
          numero: z.number(),
          distancia: z.string(),
        }),
      ),
    }),
  ),
});

const candidatesResultSchema = z.object({
  inside: z.array(z.object({ titulo: z.string(), distancia: z.string() })),
  outside: z.array(z.object({ titulo: z.string(), distancia: z.string(), raio: z.string() })),
});

/** What the scripted runtime says it can do in this slice: its reply to a request it cannot serve. */
const WHAT_I_CAN_DO =
  "pesquisar lotes, encontrar concursos pelo nome, consultar concursos dentro do raio e alterar o perfil da empresa e a categoria de um lote";

const UNKNOWN_REQUEST_REPLY = `Não sei fazer isso. Sei ${WHAT_I_CAN_DO}.`;

/** The parts of a request that the assistant cannot do, and what it says about each. */
const unsupportedParts = [
  { marker: /lucro/, note: "Não consigo calcular qual dá mais lucro." },
  {
    marker: /melhor|recomend|opini/,
    note: "Não dou opiniões nem recomendações sobre qual é a melhor obra.",
  },
];

const searchIntent = /\d+\s*km|hoje|concursos|lotes|obras até/;

const findIntent =
  /^(?:abre|abrir|procura|procurar|encontra|encontrar)\s+(?:o|a|os|as)?\s*(?:concurso\s+)?(.+?)\s*\??$/i;

const urgentIntent = /urgente/;

function extractToday(turnInput: string): string | undefined {
  const match = turnInput.match(/Data e hora \(Europe\/Lisbon\): [^(]+\((\d{4}-\d{2}-\d{2})\)/);

  return match?.[1];
}

function extractUserQuestion(turnInput: string): string {
  const marker = "\n\nPedido do utilizador:\n";
  const index = turnInput.lastIndexOf(marker);

  return index === -1 ? turnInput : turnInput.slice(index + marker.length).trim();
}

function buildSearchInput(question: string, today: string | undefined): ActionInputPayload {
  const lower = question.toLowerCase();
  const input: Record<string, ActionInputPayload[string]> = {};
  const distanceMatch = lower.match(/(\d+)\s*km/);

  if (distanceMatch?.[1] !== undefined) input.distanceKm = Number(distanceMatch[1]);

  if (lower.includes("hoje") && today !== undefined) {
    input.publicationDate = { from: today, to: today };
  }

  if (lower.includes("prazo de entrega")) input.sort = "deadline";

  return input;
}

function formatReplyFromSummary(rawResult: ActionInputPayload): string {
  const parsed = summaryResultSchema.safeParse(rawResult);

  if (!parsed.success) return "Não foi possível ler o resultado da pesquisa.";

  const {
    totalConcursos,
    totalLotes,
    effectiveDistanceKm,
    companyRadiusKm,
    limitedToRadius,
    concursos,
  } = parsed.data;

  const limitNote = limitedToRadius
    ? `O raio de pesquisa da empresa é de ${companyRadiusKm} km, pelo que a pesquisa foi limitada a ${effectiveDistanceKm} km. `
    : "";

  if (totalConcursos === 0) {
    return `${limitNote}Não foram encontrados concursos para esses critérios até ${effectiveDistanceKm} km.`;
  }

  const lines = concursos.map((concurso) => {
    const firstDistance = concurso.lotes[0]?.distancia ?? "—";

    return `• ${concurso.titulo} (${firstDistance}, ${concurso.estado})`;
  });

  const concursoWord = totalConcursos === 1 ? "concurso" : "concursos";
  const loteWord = totalLotes === 1 ? "lote" : "lotes";

  return `${limitNote}Encontrei ${totalConcursos} ${concursoWord} (${totalLotes} ${loteWord}) até ${effectiveDistanceKm} km:\n${lines.join("\n")}`;
}

/** The most urgent prazos, never one the anúncio leaves unknown: the search lists those last. */
function formatUrgentReply(rawResult: ActionInputPayload, wanted: number): string {
  const parsed = summaryResultSchema.safeParse(rawResult);

  if (!parsed.success) return "Não foi possível ler o resultado da pesquisa.";

  const known = parsed.data.concursos
    .filter((concurso) => concurso.prazoEntrega !== null)
    .slice(0, wanted);

  if (known.length === 0) return "Não há concursos abertos com prazo de entrega indicado.";

  const heading =
    known.length === 1 ? "O prazo mais urgente:" : `Os ${known.length} prazos mais urgentes:`;

  return [
    heading,
    ...known.map((concurso) => `• ${concurso.titulo} (${concurso.prazoEntrega})`),
  ].join("\n");
}

function describeInside(
  inside: readonly { titulo: string; distancia: string }[],
  insideLines: readonly string[],
  name: string,
): string[] {
  const [only] = inside;

  if (only === undefined) return [];

  if (inside.length === 1) return [`Encontrei o concurso «${only.titulo}», a ${only.distancia}.`];

  return [
    `Encontrei ${inside.length} concursos dentro do raio que correspondem a «${name}»:`,
    ...insideLines,
    "Qual deles pretende?",
  ];
}

/** What the candidates say: who matches, who must be chosen, and who is out of the radius. */
function formatFindReply(rawResult: ActionInputPayload, name: string): string {
  const parsed = candidatesResultSchema.safeParse(rawResult);

  if (!parsed.success) return "Não foi possível ler o resultado da procura.";

  const { inside, outside } = parsed.data;

  const outsideLines = outside.map(
    (candidate) =>
      `«${candidate.titulo}» está fora do raio de pesquisa: está a ${candidate.distancia} e o raio da empresa é ${candidate.raio}.`,
  );

  const insideLines = inside.map((candidate) => `• ${candidate.titulo} (${candidate.distancia})`);

  if (inside.length === 0 && outside.length === 0) {
    return `Não encontrei nenhum concurso com o nome «${name}».`;
  }

  const insideReply = describeInside(inside, insideLines, name);

  return [...insideReply, ...outsideLines].join("\n");
}

type Plan = {
  readonly tool: string;
  readonly input: ActionInputPayload;
  readonly reply: (result: ActionInputPayload) => string;
};

/** The one tool call that this request needs, or null when the assistant does not know how to help. */
function planFor(question: string, today: string | undefined): Plan | null {
  const lower = question.toLowerCase();
  const name = question.match(findIntent)?.[1];

  if (name !== undefined) {
    return {
      tool: "findConcurso",
      input: { name },
      reply: (result) => formatFindReply(result, name),
    };
  }

  if (urgentIntent.test(lower)) {
    const wanted = Number(lower.match(/(\d+)\s+prazos?/)?.[1] ?? 3);

    return {
      tool: "searchLotes",
      input: { estado: ["aberto"], sort: "deadline" },
      reply: (result) => formatUrgentReply(result, wanted),
    };
  }

  const unsupported = unsupportedParts.some((part) => part.marker.test(lower));

  if (unsupported && !searchIntent.test(lower)) return null;

  return {
    tool: "searchLotes",
    input: buildSearchInput(question, today),
    reply: formatReplyFromSummary,
  };
}

/** «muda o nome da empresa para X», and optionally «e mostra …» for after the confirmation. */
const renameIntent = /^muda o nome da empresa para (.+?)(?: e (mostra .+))?$/i;

/** What Prumod writes before the person's answers to the pending data changes (ModelInput.resume). */
const ANSWERS_START = "--- Respostas da pessoa às alterações pedidas";
const ANSWERS_END = "--- Fim das respostas ---";
const ANSWERS_CLOSING = "Continue o pedido da pessoa com estas respostas.";

/** The request's own question: the last user message that holds a turn's request marker. */
function originalQuestion(messages: readonly AssistantModelMessage[]): string {
  const turn = messages
    .filter((message) => message.role === "user")
    .reverse()
    .find((message) => message.content.includes(REQUEST_MARKER));

  return extractUserQuestion(turn?.content ?? "");
}

const REQUEST_MARKER = "\n\nPedido do utilizador:\n";

/** A data change asked for in the request: one call, which then waits for the person or is refused. */
async function renameRun(request: AssistantRunRequest, name: string): Promise<AssistantRunOutput> {
  const toolCallId = "call_scripted_rename";
  const input = { name };
  const { result } = await request.tools.call("updateCompanyProfile", input);

  const toolMessages: AssistantModelMessage[] = [
    {
      role: "assistant",
      content: "",
      toolCalls: [{ toolCallId, toolName: "updateCompanyProfile", input }],
    },
    { role: "tool", toolCallId, toolName: "updateCompanyProfile", result },
  ];

  if (request.tools.hasPendingConfirmation()) {
    return { outcome: "awaitingConfirmation", reply: "", modelMessages: toolMessages };
  }

  const reply = String(result.effect);

  return {
    outcome: "completed",
    reply,
    modelMessages: [...toolMessages, { role: "assistant", content: reply }],
  };
}

/** After the person's answers: the rest of the request when it asked for a search, then what happened. */
async function resumedRun(
  request: AssistantRunRequest,
  answers: string,
): Promise<AssistantRunOutput> {
  const rest = originalQuestion(request.messages).match(renameIntent)?.[2];
  const modelMessages: AssistantModelMessage[] = [];

  // Each answer reads «ação: o que a pessoa decidiu. O que aconteceu.»; the reply keeps what happened.
  const lines = answers.split("\n").map((line) => {
    const at = line.indexOf(". ");

    return at === -1 ? line : line.slice(at + 2);
  });

  if (rest !== undefined) {
    const plan = planFor(rest, undefined);

    if (plan !== null) {
      const toolCallId = "call_scripted_resumed";
      const { result } = await request.tools.call(plan.tool, plan.input);

      modelMessages.push(
        {
          role: "assistant",
          content: "",
          toolCalls: [{ toolCallId, toolName: plan.tool, input: plan.input }],
        },
        { role: "tool", toolCallId, toolName: plan.tool, result },
      );
      lines.push(plan.reply(result));
    }
  }

  const reply = lines.join("\n");

  return {
    outcome: "completed",
    reply,
    modelMessages: [...modelMessages, { role: "assistant", content: reply }],
  };
}

/** The person's answers, as Prumod wrote them for the model, or null when the request is not a resume. */
function answersOf(content: string): string | null {
  const start = content.indexOf(ANSWERS_START);
  const end = content.indexOf(ANSWERS_END);

  // Only the message that ends with the answers continues a request: a block earlier in a merged
  // message is an account of past changes, and the new request follows it.
  if (start === -1 || end === -1 || !content.trimEnd().endsWith(ANSWERS_CLOSING)) return null;

  return content.slice(content.indexOf("\n", start) + 1, end).trim();
}

async function defaultScriptedHandler(request: AssistantRunRequest): Promise<AssistantRunOutput> {
  const lastUser = [...request.messages].reverse().find((message) => message.role === "user");
  const content = lastUser?.content ?? "";
  const answers = answersOf(content);

  if (answers !== null) return resumedRun(request, answers);

  const question = extractUserQuestion(content);
  const rename = question.match(renameIntent)?.[1];

  if (rename !== undefined) return renameRun(request, rename);

  const plan = planFor(question, extractToday(content));

  if (plan === null) {
    return {
      outcome: "completed",
      reply: UNKNOWN_REQUEST_REPLY,
      modelMessages: [{ role: "assistant", content: UNKNOWN_REQUEST_REPLY }],
    };
  }

  const toolCallId = "call_scripted_1";
  const { result } = await request.tools.call(plan.tool, plan.input);

  const notes = unsupportedParts.flatMap((part) =>
    part.marker.test(question.toLowerCase()) ? [part.note] : [],
  );

  const reply = [plan.reply(result), ...notes].join("\n");

  const modelMessages: AssistantModelMessage[] = [
    {
      role: "assistant",
      content: "",
      toolCalls: [{ toolCallId, toolName: plan.tool, input: plan.input }],
    },
    {
      role: "tool",
      toolCallId,
      toolName: plan.tool,
      result,
    },
    {
      role: "assistant",
      content: reply,
    },
  ];

  return { outcome: "completed", reply, modelMessages };
}

/**
 * Deterministic AssistantRuntime adapter for tests and local/testing runs without a live model
 * (design «Assistant loop»): runs real GuardedTools calls and records every received request.
 * It summarises with a fixed text, and records every summarising request.
 */
export class ScriptedAssistantRuntime implements AssistantRuntime {
  readonly calls: AssistantRunRequest[] = [];
  readonly summaryCalls: AssistantSummarizeRequest[] = [];
  private readonly handler: ScriptedRunHandler;
  private readonly summarizeHandler: ScriptedSummarizeHandler;

  constructor(
    handler: ScriptedRunHandler = defaultScriptedHandler,
    summarizeHandler: ScriptedSummarizeHandler = defaultScriptedSummarizeHandler,
  ) {
    this.handler = handler;
    this.summarizeHandler = summarizeHandler;
  }

  /** A model that answers every call as unavailable, for `reason`, as the real runtime words it. */
  static unavailable(reason: AssistantUnavailableReason, now: () => Date = () => new Date()) {
    const reply = () => unavailableReply(reason, now());

    return new ScriptedAssistantRuntime(
      async () => ({
        outcome: "unavailable",
        reply: reply(),
        modelMessages: [],
        unavailableReason: reason,
      }),
      async () => ({ outcome: "unavailable", reply: reply(), unavailableReason: reason }),
    );
  }

  async run(request: AssistantRunRequest): Promise<AssistantRunOutput> {
    this.calls.push(request);

    return this.handler(request);
  }

  async summarize(request: AssistantSummarizeRequest): Promise<AssistantSummarizeOutput> {
    this.summaryCalls.push(request);

    return this.summarizeHandler(request);
  }
}
