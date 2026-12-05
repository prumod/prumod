import { z } from "zod";
import type { ActionInputPayload } from "../../../../../../../shared/actions/actions.js";
import type {
  AssistantRunRequest,
  AssistantRunResult,
  AssistantRuntime,
  AssistantSummarizeRequest,
  AssistantSummarizeResult,
} from "./assistant.runtime.js";
import type { AssistantModelMessage } from "../../../domain/conversation.types.js";

export type ScriptedRunHandler = (request: AssistantRunRequest) => Promise<AssistantRunResult>;

export type ScriptedSummarizeHandler = (
  request: AssistantSummarizeRequest,
) => Promise<AssistantSummarizeResult>;

/** What the scripted runtime answers when it is asked to summarise a conversation. */
export const SCRIPTED_SUMMARY_TEXT = "Resumo fixo da conversa anterior.";

async function defaultScriptedSummarizeHandler(): Promise<AssistantSummarizeResult> {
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
      lotes: z.array(
        z.object({
          numero: z.number(),
          distancia: z.string(),
        }),
      ),
    }),
  ),
});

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

  if (lower.includes("urgente") || lower.includes("prazo de entrega")) {
    input.sort = "deadline";
  }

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

async function defaultScriptedHandler(request: AssistantRunRequest): Promise<AssistantRunResult> {
  const lastUser = [...request.messages].reverse().find((message) => message.role === "user");
  const content = lastUser?.content ?? "";
  const today = extractToday(content);
  const question = extractUserQuestion(content);
  const input = buildSearchInput(question, today);
  const toolCallId = "call_scripted_1";

  const { result } = await request.tools.call("searchLotes", input);
  const reply = formatReplyFromSummary(result);

  const modelMessages: AssistantModelMessage[] = [
    {
      role: "assistant",
      content: "",
      toolCalls: [{ toolCallId, toolName: "searchLotes", input }],
    },
    {
      role: "tool",
      toolCallId,
      toolName: "searchLotes",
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

  async run(request: AssistantRunRequest): Promise<AssistantRunResult> {
    this.calls.push(request);

    return this.handler(request);
  }

  async summarize(request: AssistantSummarizeRequest): Promise<AssistantSummarizeResult> {
    this.summaryCalls.push(request);

    return this.summarizeHandler(request);
  }
}
