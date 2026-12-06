import { categorias } from "@prumod/shared/categorias";
import { GuardedTools } from "../../src/pages/discovery/modules/assistant/assistant.js";
import { DiscoveryView } from "../../src/shared/modules/discovery/discovery.js";
import type { PlaceSeed } from "./discoveryWorld.js";
import { GuidanceWorld, lisbonDeadlineOf, lisbonInstant, plain } from "./guidanceWorld.js";
import { centsOf } from "./tables.js";

// The steps' helpers that the bindings of the assistant's view features share.

export type Rows = readonly Readonly<Record<string, string>>[];

export type Context = { world: GuidanceWorld };

export const marrazes: PlaceSeed = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das freguesias de Marrazes e Barosa",
};

export const pombal: PlaceSeed = { distrito: "Leiria", concelho: "Pombal", freguesia: "Todas" };

export const at10On22October = ({ world }: Context) => {
  world.now = lisbonInstant("22/10/2026 10:00");
};

export function stepsOf(world: GuidanceWorld) {
  const tools = world.runtime.calls[0]?.tools;

  if (!(tools instanceof GuardedTools)) throw new Error("The scripted runtime ran no guard.");

  return tools.steps();
}

export function stepNamed(world: GuidanceWorld, action: string) {
  const found = stepsOf(world).find((step) => step.action === action);

  if (found === undefined) throw new Error(`The assistant ran no step «${action}».`);

  return found;
}

export function replyOf(world: GuidanceWorld) {
  if (world.message === undefined) throw new Error("The assistant gave no answer.");

  return plain(world.message.reply);
}

/** The view after the last tool call, or the one the last request answered with. */
export function viewOf(world: GuidanceWorld) {
  return world.toolView ?? world.returnedView();
}

/** Concursos of a Given table with places: the optional columns say where each is. */
export function addConcursos(world: GuidanceWorld, table: Rows) {
  for (const row of table) {
    world.discovery.addLote({
      concurso: row["concurso"]!,
      numero: 1,
      place: {
        distrito: row["distrito"]!,
        concelho: row["concelho"]!,
        freguesia: row["freguesia"]!,
      },
    });
  }
}

/** Concursos of a Given table, each with its lote 1 at the same place. */
export function addConcursosAt(world: GuidanceWorld, table: Rows, place: PlaceSeed) {
  for (const row of table) {
    const titulo = row["concurso"]!;
    const entidade = row["entidade adjudicante"];
    const categoria = row["categoria do CPV"];
    const valor = row["valor anunciado"];
    const prazo = row["prazo de entrega"];

    if (entidade !== undefined) world.discovery.concurso(titulo).entidade = entidade;

    if (prazo !== undefined) world.discovery.concurso(titulo).deadline = lisbonDeadlineOf(prazo);

    const lote: Parameters<GuidanceWorld["discovery"]["addLote"]>[0] = {
      concurso: titulo,
      numero: 1,
      place,
    };

    if (categoria !== undefined)
      lote.categoria = categorias.find((each) => each.name === categoria)?.id ?? null;

    if (valor !== undefined) lote.valorCents = centsOf(valor);

    world.discovery.addLote(lote);
  }
}

export function addConcursoAt(world: GuidanceWorld, titulo: string, place: PlaceSeed) {
  world.discovery.addLote({ concurso: titulo, numero: 1, place });
}

export function loteIdsOf(world: GuidanceWorld, titulos: readonly string[]) {
  return titulos.map((titulo) => world.discovery.loteIdOf(titulo, 1));
}

export function selectLotes(world: GuidanceWorld, titulos: readonly string[]) {
  world.discovery.view = DiscoveryView.withLoteSelection(
    world.discovery.view,
    loteIdsOf(world, titulos),
    "replace",
  );
}

export function distanceFilterAt(world: GuidanceWorld, km: number) {
  world.discovery.view = DiscoveryView.withFilters(
    world.discovery.view,
    { distanceKm: km },
    world.discovery.company.radius,
  );
}
