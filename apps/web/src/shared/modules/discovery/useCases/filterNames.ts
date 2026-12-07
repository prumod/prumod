import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { Alvara } from "../../company/company.js";
import { resolveCategoria } from "../domain/categoriaName.js";
import { resolveEntidade } from "../domain/entidadeName.js";
import type { EntidadeOption } from "../domain/loteList.js";
import { PlaceNameIndex } from "../domain/placeName.js";
import { placeTreeOf } from "../domain/placeTree.js";
import { RadiusFilter } from "../domain/RadiusFilter.js";
import type { ListingCompany, SearchArea } from "../domain/searchArea.js";

// How the assistant's names become the ids the listing filters by: the one resolution that
// `searchLotes` and the view actions share. A name that cannot be used is a refusal the model reads.

export type FilterRefusal = {
  reason: "invalidInput" | "outsideRadius" | "ambiguous";
  effect: string;
};

/**
 * The place ids that the assistant's place names or codes stand for, inside the radius, or the
 * refusal of the first one it cannot use.
 */
export function resolvePlaces(
  names: readonly string[],
  places: PlaceCatalogue,
  company: SearchArea,
): { placeIds: string[] } | { refusal: FilterRefusal } {
  if (names.length === 0) return { placeIds: [] };

  const index = new PlaceNameIndex(
    placeTreeOf(places, new RadiusFilter(company, places), new Map()),
    places,
  );

  const placeIds: string[] = [];

  for (const name of names) {
    const resolution = index.resolve(name);

    switch (resolution.kind) {
      case "found":
        placeIds.push(resolution.id);
        break;
      case "ambiguous": {
        const candidates = resolution.candidates
          .map((candidate) => `${candidate.label} (código ${candidate.id})`)
          .join("; ");

        return {
          refusal: {
            reason: "ambiguous",
            effect: `O local «${name}» é ambíguo; pode ser: ${candidates}.`,
          },
        };
      }

      case "outsideRadius":
        return {
          refusal: { reason: "outsideRadius", effect: `Local fora do raio de pesquisa: ${name}.` },
        };
      case "unknown":
        return { refusal: { reason: "invalidInput", effect: `Local desconhecido: ${name}.` } };
    }
  }

  return { placeIds };
}

export function resolveCategorias(
  names: readonly string[],
  company: ListingCompany,
): { categorias: CategoriaOfCpv[] } | { refusal: FilterRefusal } {
  if (names.length === 0) return { categorias: [] };

  const offered: readonly CategoriaOfCpv[] = [
    ...(company.alvara === undefined ? [] : Alvara.categorias(company.alvara)),
    POR_CLASSIFICAR,
  ];

  const resolved: CategoriaOfCpv[] = [];

  for (const name of names) {
    const match = resolveCategoria(name, offered);

    if (match.kind === "found") {
      resolved.push(match.id);
    } else {
      return {
        refusal: {
          reason: "invalidInput",
          effect: `Categoria fora das opções oferecidas: ${name}. Opções oferecidas: ${match.offered.join("; ")}.`,
        },
      };
    }
  }

  return { categorias: resolved };
}

export function resolveEntidades(
  names: readonly string[],
  offered: readonly EntidadeOption[],
): { entidadeIds: string[] } | { refusal: FilterRefusal } {
  if (names.length === 0) return { entidadeIds: [] };

  const entidadeIds: string[] = [];

  for (const name of names) {
    const match = resolveEntidade(name, offered);

    switch (match.kind) {
      case "found":
        entidadeIds.push(match.id);
        break;
      case "ambiguous": {
        const candidates = match.candidates.map((candidate) => candidate.designacao).join("; ");

        return {
          refusal: {
            reason: "ambiguous",
            effect: `A entidade adjudicante «${name}» é ambígua; pode ser: ${candidates}.`,
          },
        };
      }

      case "unknown": {
        const available =
          match.offered.length === 0
            ? "Não há entidades adjudicantes oferecidas com os filtros atuais."
            : `Entidades adjudicantes oferecidas: ${match.offered.map((option) => option.designacao).join("; ")}.`;

        return {
          refusal: {
            reason: "invalidInput",
            effect: `Entidade adjudicante fora das opções oferecidas: ${name}. ${available}`,
          },
        };
      }
    }
  }

  return { entidadeIds };
}
