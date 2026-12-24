import { z } from "zod";
import type { ActionInputPayload } from "../../../../../../../shared/actions/actions.js";
import type {
  ToolExecutor,
  AssistantRunRequest,
  AssistantRunOutput,
  AssistantRuntime,
  AssistantSummarizeRequest,
  AssistantSummarizeOutput,
  AssistantUnavailableReason,
} from "./assistant.runtime.js";
import { unavailableReply } from "./providerUnavailability.js";
import type { AssistantModelMessage } from "../../../domain/conversation.js";
import { WHAT_THE_ASSISTANT_CAN_DO } from "../../../domain/assistantCapabilities.js";

export type ScriptedRunHandler = (request: AssistantRunRequest) => Promise<AssistantRunOutput>;

export type ScriptedSummarizeHandler = (
  request: AssistantSummarizeRequest,
) => Promise<AssistantSummarizeOutput>;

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
  inside: z.array(z.object({ concursoId: z.string(), titulo: z.string(), distancia: z.string() })),
  outside: z.array(z.object({ titulo: z.string(), distancia: z.string(), raio: z.string() })),
});

const effectResultSchema = z.object({ effect: z.string() });

const concursoResultSchema = z.object({
  lotes: z.array(z.object({ loteId: z.string() })),
});

const urgentSummarySchema = z.object({
  concursos: z.array(
    z.object({
      prazoEntrega: z.string().nullable(),
      lotes: z.array(z.object({ loteId: z.string() })),
    }),
  ),
});

const UNKNOWN_REQUEST_REPLY = `Não sei fazer isso. Sei ${WHAT_THE_ASSISTANT_CAN_DO}.`;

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

type ExecutedCall = {
  readonly toolName: string;
  readonly input: ActionInputPayload;
  readonly result: ActionInputPayload;
};

type Executed = { readonly calls: readonly ExecutedCall[]; readonly reply: string };

type Plan = (
  run: (name: string, input: ActionInputPayload) => Promise<ActionInputPayload>,
) => Promise<string>;

const clearFiltersIntent = /^limp(?:a|ar)\s+(?:os\s+)?filtros/;

const closeConcursoIntent = /^fech(?:a|ar)\s+(?:o\s+)?concurso/;

const onlyIntent = /^(?:mostra|mostrar|filtra|filtrar)\s+só(?=\s|$)/;

const sortIntent = /^orden(?:a|ar)\b/;

const screenIntent = /^(?:mostra|mostrar|abre|abrir)\s+(?:o\s+)?perfil\s+da\s+empresa/;

const openIntent = /^(?:abre|abrir)\b/;

const compareIntent =
  /^compar(?:a|ar)\s+(?:o|a|os|as)?\s*(.+?)\s+e\s+(?:o|a|os|as)?\s*(.+?)\s*\??$/i;

function effectOf(result: ActionInputPayload): string {
  const parsed = effectResultSchema.safeParse(result);

  return parsed.success ? `${parsed.data.effect}.` : "Não foi possível ler o resultado.";
}

function onlyInside(result: ActionInputPayload): { concursoId: string; titulo: string } | null {
  const parsed = candidatesResultSchema.safeParse(result);

  return parsed.success && parsed.data.inside.length === 1 ? parsed.data.inside[0]! : null;
}

function comparePlan(first: string, second: string): Plan {
  return async (run) => {
    const found = [
      await run("findConcurso", { name: first }),
      await run("findConcurso", { name: second }),
    ];

    const concursos = found.map(onlyInside);

    if (concursos.some((each) => each === null)) {
      return found
        .map((each, index) => formatFindReply(each, index === 0 ? first : second))
        .join("\n");
    }

    const loteIds: string[] = [];

    for (const each of concursos) {
      const read = concursoResultSchema.safeParse(
        await run("getConcurso", { concursoId: each!.concursoId }),
      );

      if (read.success && read.data.lotes[0] !== undefined) loteIds.push(read.data.lotes[0].loteId);
    }

    return effectOf(await run("compareLotes", { loteIds }));
  };
}

function urgentPlan(wanted: number): Plan {
  return async (run) => {
    const searched = await run("searchLotes", { estado: ["aberto"], sort: "deadline" });
    const reply = formatUrgentReply(searched, wanted);
    const summary = urgentSummarySchema.safeParse(searched);

    const loteIds = summary.success
      ? summary.data.concursos
          .filter((concurso) => concurso.prazoEntrega !== null)
          .slice(0, wanted)
          .flatMap((concurso) => concurso.lotes.map((lote) => lote.loteId))
      : [];

    await run("clearFilters", {});
    await run("setSort", { sort: "deadline" });

    if (loteIds.length > 0) await run("selectLotes", { loteIds, mode: "replace" });

    return reply;
  };
}

function findPlan(name: string, andOpen: boolean): Plan {
  return async (run) => {
    const found = await run("findConcurso", { name });
    const only = andOpen ? onlyInside(found) : null;

    if (only === null) return formatFindReply(found, name);

    return effectOf(await run("openConcurso", { concursoId: only.concursoId }));
  };
}

function searchPlan(question: string, today: string | undefined): Plan {
  return async (run) =>
    formatReplyFromSummary(await run("searchLotes", buildSearchInput(question, today)));
}

function planFor(question: string, today: string | undefined): Plan | null {
  const lower = question.toLowerCase();
  const name = question.match(findIntent)?.[1];
  const compared = question.match(compareIntent);

  if (compared?.[1] !== undefined && compared[2] !== undefined)
    return comparePlan(compared[1], compared[2]);

  if (closeConcursoIntent.test(lower))
    return async (run) => effectOf(await run("closeConcurso", {}));

  if (clearFiltersIntent.test(lower)) return async (run) => effectOf(await run("clearFilters", {}));

  if (screenIntent.test(lower))
    return async (run) => effectOf(await run("openScreen", { screen: "empresa" }));

  if (sortIntent.test(lower)) {
    const sort = lower.includes("prazo") ? "deadline" : "publicationDate";

    return async (run) => effectOf(await run("setSort", { sort }));
  }

  if (onlyIntent.test(lower)) {
    const { distanceKm, publicationDate } = buildSearchInput(question, today);
    const filters: Record<string, ActionInputPayload[string]> = {};

    if (distanceKm !== undefined) filters.distanceKm = distanceKm;

    if (publicationDate !== undefined) filters.publicationDate = publicationDate;

    return async (run) => effectOf(await run("setFilters", filters));
  }

  if (urgentIntent.test(lower)) return urgentPlan(Number(lower.match(/(\d+)\s+prazos?/)?.[1] ?? 3));

  if (name !== undefined) return findPlan(name, openIntent.test(lower));

  const unsupported = unsupportedParts.some((part) => part.marker.test(lower));

  if (unsupported && !searchIntent.test(lower)) return null;

  return searchPlan(question, today);
}

async function execute(plan: Plan, tools: ToolExecutor): Promise<Executed> {
  const calls: ExecutedCall[] = [];

  const reply = await plan(async (toolName, input) => {
    const { result } = await tools.call(toolName, input);

    calls.push({ toolName, input, result });

    return result;
  });

  return { calls, reply };
}

const renameIntent = /^muda o nome da empresa para (.+?)(?: e (mostra .+))?$/i;

const ANSWERS_START = "--- Respostas da pessoa às alterações pedidas";
const ANSWERS_END = "--- Fim das respostas ---";
const ANSWERS_CLOSING = "Continue o pedido da pessoa com estas respostas.";

function originalQuestion(messages: readonly AssistantModelMessage[]): string {
  const turn = messages
    .filter((message) => message.role === "user")
    .reverse()
    .find((message) => message.content.includes(REQUEST_MARKER));

  return extractUserQuestion(turn?.content ?? "");
}

const REQUEST_MARKER = "\n\nPedido do utilizador:\n";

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

async function resumedRun(
  request: AssistantRunRequest,
  answers: string,
): Promise<AssistantRunOutput> {
  const rest = originalQuestion(request.messages).match(renameIntent)?.[2];
  const modelMessages: AssistantModelMessage[] = [];

  const lines = answers.split("\n").map((line) => {
    const at = line.indexOf(". ");

    return at === -1 ? line : line.slice(at + 2);
  });

  if (rest !== undefined) {
    const plan = planFor(rest, undefined);

    if (plan !== null) {
      const executed = await execute(plan, request.tools);

      const withIds = executed.calls.map((call, index) => ({
        ...call,
        toolCallId: `call_scripted_resumed_${index + 1}`,
      }));

      modelMessages.push(
        {
          role: "assistant",
          content: "",
          toolCalls: withIds.map(({ toolCallId, toolName, input }) => ({
            toolCallId,
            toolName,
            input,
          })),
        },
        ...withIds.map(({ toolCallId, toolName, result }): AssistantModelMessage => ({
          role: "tool",
          toolCallId,
          toolName,
          result,
        })),
      );
      lines.push(executed.reply);
    }
  }

  const reply = lines.join("\n");

  return {
    outcome: "completed",
    reply,
    modelMessages: [...modelMessages, { role: "assistant", content: reply }],
  };
}

function answersOf(content: string): string | null {
  const start = content.indexOf(ANSWERS_START);
  const end = content.indexOf(ANSWERS_END);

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

  const executed = await execute(plan, request.tools);

  const notes = unsupportedParts.flatMap((part) =>
    part.marker.test(question.toLowerCase()) ? [part.note] : [],
  );

  const reply = [executed.reply, ...notes].join("\n");

  const withIds = executed.calls.map((call, index) => ({
    ...call,
    toolCallId: `call_scripted_${index + 1}`,
  }));

  const modelMessages: AssistantModelMessage[] = [
    {
      role: "assistant",
      content: "",
      toolCalls: withIds.map(({ toolCallId, toolName, input }) => ({
        toolCallId,
        toolName,
        input,
      })),
    },
    ...withIds.map(({ toolCallId, toolName, result }): AssistantModelMessage => ({
      role: "tool",
      toolCallId,
      toolName,
      result,
    })),
    { role: "assistant", content: reply },
  ];

  return { outcome: "completed", reply, modelMessages };
}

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
