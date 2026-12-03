import { POR_CLASSIFICAR } from "@prumod/shared/categorias";
import type { Place, PlaceCatalogue } from "@prumod/shared/places";
import { recolhaState } from "@prumod/shared/recolha";
import { boundingBoxOf } from "../../domain/boundingBox.js";
import type { CandidateLote } from "../../domain/candidateLote.js";
import { DeadlineFilter } from "../../domain/deadline.filter.js";
import { DistanceFilter } from "../../domain/distance.filter.js";
import type { DiscoverySearch } from "../../domain/discoverySearch.js";
import { estadoOf } from "../../domain/estado.js";
import { EstadoFilter } from "../../domain/estado.filter.js";
import type {
  ConcursoGroup,
  ListedLote,
  LoteList,
  LoteWarning,
  RecolhaDate,
} from "../../domain/loteList.js";
import type { LoteFilter } from "../../domain/lote.filter.js";
import { lisbonDate } from "../../domain/lisbon.js";
import { PlaceFilter } from "../../domain/place.filter.js";
import { containsPlace } from "../../domain/placeSelection.js";
import { placeTreeOf } from "../../domain/placeTree.js";
import { PublicationDateFilter } from "../../domain/publicationDate.filter.js";
import { RadiusFilter } from "../../domain/radius.filter.js";
import type { SearchArea } from "../../domain/searchArea.js";
import type { LoteRepository, Narrowing } from "./lote.repository.js";
import type { RecolhaRepository } from "./recolha.repository.js";

export type ListLotesContext = {
  /** The company the request is for: its location and radius. */
  readonly company: SearchArea;
  readonly now: Date;
};

const collator = new Intl.Collator("pt-PT");

const DAY = 24 * 60 * 60 * 1000;

function shiftedByDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** A range of more than a year has no recolha states: the listing reads the table within a bounded range only. */
const MAX_RECOLHA_DAYS = 366;

/** Every date from `from` to `to`, both included; none when `to` is before `from`. */
function datesBetween(from: string, to: string) {
  const days =
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

  if (days < 1 || days > MAX_RECOLHA_DAYS) return [];

  return Array.from({ length: days }, (_, offset) => shiftedByDays(from, offset));
}

/** What the database may drop: a loose bound that never removes a lote the filters admit. */
function narrowingOf(area: SearchArea, search: DiscoverySearch, now: Date): Narrowing {
  const { from, to } = search.publicationDate;

  const widened = {
    from: from === undefined ? undefined : shiftedByDays(from, -1),
    to: to === undefined ? undefined : shiftedByDays(to, 1),
  };

  const prazoTerminadoIsOff = search.estado.length > 0 && !search.estado.includes("prazoTerminado");

  return {
    box: boundingBoxOf(area),
    publicationDate: widened,
    deadlineNotBefore: prazoTerminadoIsOff ? new Date(now.getTime() - DAY) : null,
  };
}

type Group = { concurso: CandidateLote["concurso"]; listed: ListedLote[] };

/** The soonest prazo first and the concursos without one last, or the newest publication first. */
function byOrder(sort: DiscoverySearch["sort"]) {
  const byTitle = (one: Group, other: Group) =>
    collator.compare(one.concurso.titulo, other.concurso.titulo) ||
    one.concurso.id.localeCompare(other.concurso.id);

  if (sort === "publicationDate")
    return (one: Group, other: Group) =>
      other.concurso.publicationDate.localeCompare(one.concurso.publicationDate) ||
      byTitle(one, other);

  return (one: Group, other: Group) => {
    const first = one.concurso.deadline?.getTime() ?? Infinity;
    const second = other.concurso.deadline?.getTime() ?? Infinity;

    return (first === second ? 0 : first < second ? -1 : 1) || byTitle(one, other);
  };
}

function warningsOf(lote: CandidateLote): LoteWarning[] {
  const warnings: LoteWarning[] = [];

  if (lote.placeKind === "variosLocais" || lote.placeKind === "localizacaoDesconhecida")
    warnings.push(lote.placeKind);

  if (lote.valorCents === null) warnings.push("valorNaoIndicado");

  if (lote.concurso.lotesAlterados) warnings.push("lotesAlterados");

  return warnings;
}

/** The distrito, concelho and freguesia names of a lote's leaf; «Todo o país» fills the first. */
function placeNames(leaf: Place | undefined, places: PlaceCatalogue) {
  if (leaf === undefined) return { distrito: null, concelho: null, freguesia: null };

  const path = [...places.parentsOf(leaf.id).reverse(), leaf];

  return {
    distrito: path[0]?.name ?? null,
    concelho: path[1]?.name ?? null,
    freguesia: path[2]?.name ?? null,
  };
}

/**
 * The lotes within the company's radius, grouped by concurso: one narrowing query, then one pure
 * pass that decides the radius, the filters, the estado and the order.
 */
export class ListLotesUseCase {
  constructor(
    private readonly dependencies: {
      lotes: LoteRepository;
      recolhas: RecolhaRepository;
      places: PlaceCatalogue;
    },
  ) {}

  /** The state of each date of a bounded publication range, read from the recolha table once. */
  private async recolhaDates(search: DiscoverySearch, now: Date): Promise<RecolhaDate[]> {
    const { from, to } = search.publicationDate;

    if (from === undefined || to === undefined) return [];

    const dates = datesBetween(from, to);

    if (dates.length === 0) return [];

    const runs = new Map(
      (await this.dependencies.recolhas.findRange(from, to)).map((run) => [
        run.publicationDate,
        run,
      ]),
    );

    const today = lisbonDate(now);

    return dates.map((date) => ({ date, state: recolhaState(runs.get(date), date, today) }));
  }

  async execute(context: ListLotesContext, search: DiscoverySearch): Promise<LoteList> {
    const { lotes, places } = this.dependencies;
    const radius = new RadiusFilter(context.company, places);

    const distanceKm = Math.min(
      search.distanceKm ?? context.company.radius.km,
      context.company.radius.km,
    );

    // Every filter but the place filter: the place tree counts the lotes that pass these.
    const filters: LoteFilter[] = [
      radius,
      new DistanceFilter(radius, distanceKm),
      new PublicationDateFilter(search.publicationDate),
      new DeadlineFilter(search.deadline),
      new EstadoFilter(search.estado, context.now),
    ];

    const candidates = await lotes.findCandidates(
      narrowingOf(context.company, search, context.now),
    );

    const passing = candidates.filter((lote) => filters.every((filter) => filter.admits(lote)));

    const lotesByPlace = new Map<string, number>();

    for (const lote of passing) {
      if (lote.placeId === null) continue;

      lotesByPlace.set(lote.placeId, (lotesByPlace.get(lote.placeId) ?? 0) + 1);
    }

    const placeTree = placeTreeOf(places, radius, lotesByPlace);

    // A chosen place that is no longer inside the radius drops out of the filter.
    const placeIds = search.placeIds.filter((id) => containsPlace(placeTree, id));
    const placeFilter = new PlaceFilter(placeIds, places);

    const groups = new Map<string, Group>();

    for (const lote of passing) {
      if (!placeFilter.admits(lote)) continue;

      const group = groups.get(lote.concurso.id) ?? { concurso: lote.concurso, listed: [] };

      group.listed.push({
        id: lote.id,
        numero: lote.numero,
        obra: lote.obra,
        categoria: lote.categoriaCpv ?? POR_CLASSIFICAR,
        valorCents: lote.valorCents,
        place: placeNames(lote.placeId === null ? undefined : places.get(lote.placeId), places),
        distanceKm: radius.distanceKmOf(lote),
        pointApproximate: lote.pointApproximate,
        warnings: warningsOf(lote),
      });
      groups.set(lote.concurso.id, group);
    }

    const ordered: ConcursoGroup[] = [...groups.values()]
      .sort(byOrder(search.sort))
      .map(({ concurso, listed }) => ({
        concursoId: concurso.id,
        titulo: concurso.titulo,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline === null ? null : concurso.deadline.toISOString(),
        estado: estadoOf(concurso, context.now),
        lotes: listed.sort((one, other) => one.numero - other.numero),
      }));

    return {
      filters: { distanceKm, placeIds },
      placeTree,
      count: ordered.reduce((sum, group) => sum + group.lotes.length, 0),
      groups: ordered,
      recolhas: await this.recolhaDates(search, context.now),
    };
  }
}
