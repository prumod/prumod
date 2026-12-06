import type { CategoriaId } from "@prumod/shared/categorias";
import {
  ChangeNotPending,
  GetConversationUseCase,
  ScriptedAssistantRuntime,
  SetAssistantModeUseCase,
  type AssistantMode,
  type AssistantRunOutput,
  type ConversationMessageView,
  type ConversationStepView,
  type ConversationView,
  type ScriptedRunHandler,
} from "../../src/pages/discovery/modules/assistant/assistant.js";
import { ANA_ID, answer, askAna, contextFor, ensureSeeded, type World } from "./assistantWorld.js";

// The world of the assistant's data-change scenarios (features/assistant/assistant-data-changes.feature):
// the assistant world, and what the person does with a pending change.
export type DataWorld = World & {
  /** The answers of the confirmation the person already made, to repeat it. */
  answered?: { stepIds: readonly string[]; position: number };
};

export const NEW_NAME = "Prumod Leiria";

export const ORIGINAL_NAME = "Prumod de teste";

export async function conversationOf(world: World, userId = ANA_ID): Promise<ConversationView> {
  await ensureSeeded(world);

  return new GetConversationUseCase(world.store.conversations(), world.store.preferences()).execute(
    contextFor(world, userId),
  );
}

export async function lastMessageOf(world: World, userId = ANA_ID) {
  const message = (await conversationOf(world, userId)).messages.at(-1);

  if (message === undefined) throw new Error("The conversation has no message.");

  return message;
}

export function stepOf(message: ConversationMessageView, action: string): ConversationStepView {
  const step = message.steps.find((each) => each.action === action);

  if (step === undefined) throw new Error(`The message has no step «${action}».`);

  return step;
}

/** The lote of a concurso by its title, as the assistant finds it: the words folded. */
export async function loteOf(world: World, titulo: string, numero: number) {
  const words = titulo.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase().split(" ");

  const lote = (await world.store.lotes().findByTitleWords(words)).find(
    (each) => each.numero === numero,
  );

  if (lote === undefined) throw new Error(`Unknown lote ${numero} of «${titulo}».`);

  return lote;
}

export async function companyName(world: World) {
  return (await world.store.companies().get(world.company.id))?.name;
}

export async function chooseMode(world: World, mode: AssistantMode, userId = ANA_ID) {
  await ensureSeeded(world);

  await new SetAssistantModeUseCase(world.store.preferences()).execute(contextFor(world, userId), {
    mode,
  });
}

export async function askForNewName(world: World) {
  await askAna(world, `muda o nome da empresa para ${NEW_NAME}`);
}

/** The person answers every pending data change of the last message. */
export async function answerPending(world: DataWorld, confirmed: boolean) {
  const message = await lastMessageOf(world);

  const stepIds = message.steps
    .filter((step) => step.confirmation === "pending")
    .map((step) => step.id);

  world.answered = { stepIds, position: message.nextRunPosition };
  await answer(world, stepIds, confirmed, message.nextRunPosition);
}

export function confirmedMessage(world: DataWorld): ConversationMessageView {
  if (!world.confirmed?.isOk) throw new Error("Expected the confirmation to continue the request.");

  return world.confirmed.value.message;
}

export function expectNotPending(world: DataWorld) {
  if (world.confirmed === undefined || world.confirmed.isOk) {
    throw new Error("Expected the confirmation to fail.");
  }

  return world.confirmed.error;
}

export { ChangeNotPending };

const answersMarker = "Respostas da pessoa";

function isResumed(request: Parameters<ScriptedRunHandler>[0]) {
  return request.messages.some(
    (message) => message.role === "user" && message.content.includes(answersMarker),
  );
}

function awaiting(
  request: Parameters<ScriptedRunHandler>[0],
  tool: string,
  input: Record<string, string | number | null>,
  result: Record<string, string>,
): AssistantRunOutput {
  return {
    outcome: request.tools.hasPendingConfirmation() ? "awaitingConfirmation" : "completed",
    reply: "",
    modelMessages: [
      {
        role: "assistant",
        content: "",
        toolCalls: [{ toolCallId: "call_data_1", toolName: tool, input }],
      },
      { role: "tool", toolCallId: "call_data_1", toolName: tool, result },
    ],
  };
}

/** A model that gives one lote a categoria (or resets it), and then, once answered, says it is done. */
export function categoriaModel(
  world: World,
  titulo: string,
  numero: number,
  categoria: CategoriaId | null,
) {
  return new ScriptedAssistantRuntime(async (request) => {
    if (isResumed(request)) {
      return {
        outcome: "completed",
        reply: "Feito.",
        modelMessages: [{ role: "assistant", content: "Feito." }],
      };
    }

    const lote = await loteOf(world, titulo, numero);

    const input = { loteId: lote.id, categoria };
    const { result } = await request.tools.call("setLoteCategoria", input);

    return awaiting(request, "setLoteCategoria", input, {
      outcome: String(result.outcome),
      effect: String(result.effect),
    });
  });
}

/** A model that searches `searches` times, then asks to change the name, and searches once more when answered. */
export function searchesThenRenameModel(searches: number) {
  return new ScriptedAssistantRuntime(async (request) => {
    if (isResumed(request)) {
      await request.tools.call("searchLotes", {});

      return {
        outcome: "completed",
        reply: "Pesquisei outra vez.",
        modelMessages: [{ role: "assistant", content: "Pesquisei outra vez." }],
      };
    }

    for (let index = 1; index <= searches; index++) {
      await request.tools.call("searchLotes", { distanceKm: index });
    }

    const input = { name: NEW_NAME };
    const { result } = await request.tools.call("updateCompanyProfile", input);

    return awaiting(request, "updateCompanyProfile", input, {
      outcome: String(result.outcome),
      effect: String(result.effect),
    });
  });
}

/** A model that narrows what the page shows to 30 km, as «mostra só os concursos até 30 km» asks. */
export function viewModel() {
  return new ScriptedAssistantRuntime(async (request) => {
    await request.tools.call("setFilters", { distanceKm: 30 });

    return {
      outcome: "completed",
      reply: "Mostro só os concursos até 30 km.",
      modelMessages: [{ role: "assistant", content: "Mostro só os concursos até 30 km." }],
    };
  });
}
