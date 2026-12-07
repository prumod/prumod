import { expect } from "vitest";
import { lisbonWallTime } from "../../src/modules/recolha/recolha";
import type { Concurso, Lote } from "../../src/modules/recolha/recolha";
import type { RecolhaWorld } from "./recolhaWorld";

export function single<T>(items: readonly T[]): T {
  expect(items).toHaveLength(1);

  return items[0]!;
}

export function concursoTitled(world: RecolhaWorld, titulo: string): Concurso {
  return single(world.concursos.all().filter((concurso) => concurso.props.titulo === titulo));
}

/** «15/12/2026 17:00», Lisbon time. */
export function deadlineOf(text: string) {
  const [date, time] = text.split(" ");
  const [day, month, year] = (date ?? "").split("/").map(Number);
  const [hour, minute] = (time ?? "").split(":").map(Number);

  return lisbonWallTime(year!, month!, day!, hour!, minute!).getOrThrow();
}

/** «Marrazes e Barosa» as the anúncio prints the freguesia of the Leiria place. */
export const printedMarrazes = {
  distrito: "Leiria",
  concelho: "Leiria",
  freguesia: "União das Freguesias de Marrazes e Barosa",
};

/** «LOT-0002» → 2. */
export function loteNumeroOf(identificador: string) {
  const match = /^LOT-(\d{4})$/.exec(identificador);

  if (match === null) throw new Error("Not a lote identifier: " + identificador);

  return Number(match[1]);
}

/**
 * The ⚠ the people see on a lote, from the facts the recolha stores. The web app derives the same
 * words from the same facts (shared/modules/discovery/domain/listedLote.ts and loteFormat.ts), and
 * its own scenarios show them on the screen.
 */
export function avisosOf(concurso: Concurso, lote: Lote): string[] {
  return [
    lote.place.kind === "variosLocais" ? "Vários locais" : null,
    lote.place.kind === "localizacaoDesconhecida" ? "Localização desconhecida" : null,
    lote.valorCents === null ? "Valor não indicado no anúncio" : null,
    concurso.props.lotesAlterados ? "Lotes alterados no anúncio" : null,
    concurso.props.deadline === null ? "Prazo de entrega não indicado no anúncio" : null,
  ].filter((aviso) => aviso !== null);
}
