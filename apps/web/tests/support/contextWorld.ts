import type { AssistantRunRequest } from "../../src/pages/discovery/modules/assistant/assistant.js";
import { ScriptedAssistantRuntime } from "../../src/pages/discovery/modules/assistant/assistant.js";
import { MemoryAssistantStore, defaultCompany, listingOf, type World } from "./assistantWorld.js";
import { winterInstant } from "./discoveryWorld.js";
import { isoDate } from "./tables.js";

/** The concurso the context tests comment on and cite. */
export const ESCOLA = "Escola Básica de Marrazes";

/** A world at 10:00 on 02/12/2026 with the Escola concurso (lote 1 in Leiria), and no model yet. */
export function worldWithEscola(): World {
  return {
    store: new MemoryAssistantStore(),
    company: defaultCompany(),
    now: winterInstant(2, 12, 10, 0),
    concursos: [
      {
        titulo: ESCOLA,
        texto: `Anúncio público de ${ESCOLA}.`,
        entidade: "Município de Leiria",
        publicationDate: isoDate("02/12/2026"),
        distrito: "Leiria",
        concelho: "Leiria",
        freguesia: "União das freguesias de Marrazes e Barosa",
      },
    ],
    seeded: false,
    runtime: new ScriptedAssistantRuntime(),
    dailyLimit: 20,
    injectionToolResults: [],
    externalRequests: 0,
  };
}

/** The ids of the Escola concurso and its lote 1, as the listing gives them. */
export async function escolaIds(world: World) {
  const list = await listingOf(world);

  const group = list.groups.find((each) => each.titulo === ESCOLA);
  const lote = group?.lotes.find((each) => each.numero === 1);

  if (group === undefined || lote === undefined)
    throw new Error("The listing has no Escola lote 1.");

  return { concursoId: group.concursoId, loteId: lote.id };
}

/** The turn input of a model call: the last user message, with the turn block, sent context and request. */
export function turnInputOf(request: AssistantRunRequest | undefined): string {
  const turn = request?.messages.findLast((message) => message.role === "user");

  if (turn === undefined || turn.role !== "user") throw new Error("The model was not called.");

  return turn.content;
}
