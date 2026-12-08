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
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { LoteRepository } from "../../repos/lote/lote.repository.js";
import type { ListLotesContext, ListLotesUseCase } from "../listLotes/listLotes.useCase.js";

/** The most candidates of each kind that one search returns. */
export const MAX_CANDIDATES = 10;

/**
 * The most concursos one search reads, the nearest to the company first. One more is asked for, so
 * a search can tell that a name matches more than it reads.
 */
export const MAX_SEARCHED = 50;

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

/**
 * Finds a concurso by name (the assistant's one capability beyond the person's). The company's
 * radius is the only limit: a concurso is inside when one of its lotes is, and outside it only its
 * title and distance are returned. «Listed» tells whether the person's listing shows the concurso.
 */
export class FindConcursoUseCase {
  constructor(
    private readonly dependencies: {
      lotes: LoteRepository;
      places: PlaceCatalogue;
      listLotes: ListLotesUseCase;
    },
  ) {}

  /** `listing` is the search of the view the person sees; without one, the default listing. */
  async execute(
    context: ListLotesContext,
    name: string,
    listing: Omit<DiscoverySearch, "consultaId" | "comparisonLoteIds"> = defaultSearch,
  ): Promise<Result<ConcursoCandidates>> {
    const { lotes, places, listLotes } = this.dependencies;
    const radius = new RadiusFilter(context.company, places);

    const found = await lotes.findByTitleWords(nameWords(name), {
      to: context.company.location,
      limit: MAX_SEARCHED + 1,
    });

    const groups = found.reduce(
      (byConcurso, lote) =>
        byConcurso.set(lote.concurso.id, [...(byConcurso.get(lote.concurso.id) ?? []), lote]),
      new Map<string, PublicLoteReadModel[]>(),
    );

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

    // A concurso outside the radius has a point unless its place is a whole distrito; it is listed
    // all the same, with no distance, so the model can say that it exists and is far.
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
    });
  }
}
