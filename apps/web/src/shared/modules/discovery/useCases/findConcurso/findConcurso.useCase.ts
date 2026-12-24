import { ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { PublicLoteReadModel } from "../../domain/candidateLote.readModel.js";
import type {
  ConcursoCandidates,
  InsideCandidate,
  OutsideCandidate,
} from "../../domain/concursoCandidates.js";
import { nameWords } from "../../domain/concursoName.js";
import { defaultSearch, type DiscoverySearch } from "../../domain/discoverySearch.js";
import { groupedBy } from "../../domain/titleSearch.js";
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { LoteRepository } from "../../repos/lote/lote.repository.js";
import type { ListLotesContext, ListLotesUseCase } from "../listLotes/listLotes.useCase.js";

export const MAX_CANDIDATES = 10;

export const MAX_SEARCHED = 50;

export const MAX_LOTES_PER_CONCURSO = 10;

type Nearest = { readonly distanceKm: number; readonly pointApproximate: boolean };

function nearestOf(lotes: readonly PublicLoteReadModel[], radius: RadiusFilter) {
  return lotes
    .flatMap((lote): Nearest[] => {
      const distanceKm = radius.distanceKmOf(lote);

      return distanceKm === null ? [] : [{ distanceKm, pointApproximate: lote.pointApproximate }];
    })
    .toSorted((one, other) => one.distanceKm - other.distanceKm)[0];
}

const byDistance = (one: number | null, other: number | null) =>
  (one ?? Infinity) - (other ?? Infinity);

export class FindConcursoUseCase {
  constructor(
    private readonly dependencies: {
      lotes: LoteRepository;
      places: PlaceCatalogue;
      listLotes: ListLotesUseCase;
    },
  ) {}

  async execute(
    context: ListLotesContext,
    name: string,
    listing: Omit<DiscoverySearch, "consultaId" | "comparisonLoteIds"> = defaultSearch,
  ): Promise<Result<ConcursoCandidates>> {
    const { lotes, places, listLotes } = this.dependencies;
    const radius = new RadiusFilter(context.company, places);

    const found = await lotes.findByTitleWords(nameWords(name), {
      to: context.company.location,
      radiusKm: context.company.radius,
      insideDistritos: radius.insideDistritos(),
      limit: MAX_SEARCHED + 1,
      lotesPerConcurso: MAX_LOTES_PER_CONCURSO,
    });

    const groups = groupedBy(found.lotes, (lote) => lote.concurso.id);

    const concursos = [...groups.values()].map((group) => ({
      concurso: group[0]!.concurso,
      inside: group.filter((lote) => radius.admits(lote)),
      all: group,
    }));

    const insideConcursos = concursos.filter((each) => each.inside.length > 0);

    const listed =
      insideConcursos.length === 0
        ? new Set<string>()
        : new Set(
            (await listLotes.execute(context, listing))
              .match({ ok: (value) => value, err: (error: never) => error })
              .groups.map((each) => each.concursoId),
          );

    const insideAll = insideConcursos
      .map((each): InsideCandidate => {
        const nearest = nearestOf(each.inside, radius);

        return {
          concursoId: each.concurso.id,
          titulo: each.concurso.titulo,
          distanceKm: nearest?.distanceKm ?? null,
          pointApproximate: nearest?.pointApproximate ?? false,
          listed: listed.has(each.concurso.id),
        };
      })
      .toSorted(
        (one, other) =>
          byDistance(one.distanceKm, other.distanceKm) || one.titulo.localeCompare(other.titulo),
      );

    const outsideAll = concursos
      .flatMap((each): OutsideCandidate[] =>
        each.inside.length > 0
          ? []
          : [
              {
                titulo: each.concurso.titulo,
                distanceKm: nearestOf(each.all, radius)?.distanceKm ?? null,
              },
            ],
      )
      .toSorted(
        (one, other) =>
          byDistance(one.distanceKm, other.distanceKm) || one.titulo.localeCompare(other.titulo),
      );

    return ok({
      radiusKm: context.company.radius,
      inside: insideAll.slice(0, MAX_CANDIDATES),
      outside: outsideAll.slice(0, MAX_CANDIDATES),
      cut:
        groups.size > MAX_SEARCHED ||
        insideAll.length > MAX_CANDIDATES ||
        outsideAll.length > MAX_CANDIDATES,
      omittedLotes: found.omittedLotes,
    });
  }
}
