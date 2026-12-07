import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import { err, ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { RefusalReason } from "../../../actions/actions.js";
import { Alvara } from "../../company/company.js";
import { resolveCategoria } from "../domain/categoriaName.js";
import { resolveEntidade } from "../domain/entidadeName.js";
import { AmbiguousFilterName } from "../domain/exceptions/ambiguousFilterName.exception.js";
import { FilterNameOutsideRadius } from "../domain/exceptions/filterNameOutsideRadius.exception.js";
import { UnknownFilterName } from "../domain/exceptions/unknownFilterName.exception.js";
import type { EntidadeOption } from "../domain/loteList.js";
import { PlaceNameIndex } from "../domain/placeName.js";
import { placeTreeOf } from "../domain/placeTree.js";
import { RadiusFilter } from "../domain/RadiusFilter.js";
import type { ListingCompany, SearchArea } from "../domain/searchArea.js";

// How the assistant's names become the ids the listing filters by: the one resolution that
// `searchLotes` and the view actions share. A name that cannot be used is a refusal the model reads.

/** A name that cannot be used: the three ways a filter name is refused. */
export type FilterNameException = UnknownFilterName | AmbiguousFilterName | FilterNameOutsideRadius;

/** The reason and the Portuguese text a refused filter name records. */
export type FilterRefusal = { readonly reason: RefusalReason; readonly effect: string };

export function filterNameRefusal(exception: FilterNameException): FilterRefusal {
  return exception.match({
    UnknownFilterName: (e): FilterRefusal => ({ reason: "invalidInput", effect: e.message }),
    AmbiguousFilterName: (e): FilterRefusal => ({ reason: "ambiguous", effect: e.message }),
    FilterNameOutsideRadius: (e): FilterRefusal => ({ reason: "outsideRadius", effect: e.message }),
  });
}

/**
 * The place ids that the assistant's place names or codes stand for, inside the radius, or the
 * refusal of the first one it cannot use.
 */
export function resolvePlaces(
  names: readonly string[],
  places: PlaceCatalogue,
  company: SearchArea,
): Result<string[], FilterNameException> {
  if (names.length === 0) return ok([]);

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

        return err(
          new AmbiguousFilterName({
            message: `O local «${name}» é ambíguo; pode ser: ${candidates}.`,
          }),
        );
      }

      case "outsideRadius":
        return err(
          new FilterNameOutsideRadius({ message: `Local fora do raio de pesquisa: ${name}.` }),
        );
      case "unknown":
        return err(new UnknownFilterName({ message: `Local desconhecido: ${name}.` }));
    }
  }

  return ok(placeIds);
}

export function resolveCategorias(
  names: readonly string[],
  company: ListingCompany,
): Result<CategoriaOfCpv[], FilterNameException> {
  if (names.length === 0) return ok([]);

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
      return err(
        new UnknownFilterName({
          message: `Categoria fora das opções oferecidas: ${name}. Opções oferecidas: ${match.offered.join("; ")}.`,
        }),
      );
    }
  }

  return ok(resolved);
}

export function resolveEntidades(
  names: readonly string[],
  offered: readonly EntidadeOption[],
): Result<string[], FilterNameException> {
  if (names.length === 0) return ok([]);

  const entidadeIds: string[] = [];

  for (const name of names) {
    const match = resolveEntidade(name, offered);

    switch (match.kind) {
      case "found":
        entidadeIds.push(match.id);
        break;
      case "ambiguous": {
        const candidates = match.candidates.map((candidate) => candidate.designacao).join("; ");

        return err(
          new AmbiguousFilterName({
            message: `A entidade adjudicante «${name}» é ambígua; pode ser: ${candidates}.`,
          }),
        );
      }

      case "unknown": {
        const available =
          match.offered.length === 0
            ? "Não há entidades adjudicantes oferecidas com os filtros atuais."
            : `Entidades adjudicantes oferecidas: ${match.offered.map((option) => option.designacao).join("; ")}.`;

        return err(
          new UnknownFilterName({
            message: `Entidade adjudicante fora das opções oferecidas: ${name}. ${available}`,
          }),
        );
      }
    }
  }

  return ok(entidadeIds);
}
