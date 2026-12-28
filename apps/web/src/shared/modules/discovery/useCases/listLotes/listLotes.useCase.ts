import { concursoFacts } from "../../domain/concursoFacts.js";
import { POR_CLASSIFICAR, type CategoriaOfCpv } from "@prumod/shared/categorias";
import { ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { recolhaState } from "@prumod/shared/recolha";
import { Alvara } from "../../../company/company.js";
import { boundingBoxOf } from "../../domain/boundingBox.js";
import type { CandidateLoteReadModel } from "../../domain/candidateLote.readModel.js";
import { CategoriaFilter } from "../../domain/CategoriaFilter.js";
import { DeadlineFilter } from "../../domain/DeadlineFilter.js";
import type { DiscoverySearch } from "../../domain/discoverySearch.js";
import { EntidadeFilter } from "../../domain/EntidadeFilter.js";
import { estadoOf } from "../../domain/estado.js";
import { EstadoFilter } from "../../domain/EstadoFilter.js";
import type {
  ConcursoGroup,
  EntidadeOption,
  ListedLote,
  LoteList,
  RecolhaDate,
} from "../../domain/loteList.js";
import { lisbonDate } from "../../domain/lisbon.js";
import { listedLoteOf } from "../../domain/listedLote.js";
import { PlaceFilter } from "../../domain/PlaceFilter.js";
import { containsPlace } from "../../domain/placeSelection.js";
import { placeTreeOf } from "../../domain/placeTree.js";
import { PublicationDateFilter } from "../../domain/PublicationDateFilter.js";
import { RadiusFilter } from "../../domain/RadiusFilter.js";
import type { ListingCompany, SearchArea } from "../../domain/searchArea.js";
import { ValorFilter } from "../../domain/ValorFilter.js";
import type { LoteRepository, Narrowing } from "../../repos/lote/lote.repository.js";
import type { RecolhaRepository } from "../../repos/recolha/recolha.repository.js";

export type ListLotesContext = {
  readonly company: ListingCompany;
  readonly now: Date;
};

const collator = new Intl.Collator("pt-PT");

const DAY = 24 * 60 * 60 * 1000;

function shiftedByDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

const MAX_RECOLHA_DAYS = 366;

function datesBetween(from: string, to: string) {
  const days =
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

  if (days < 1 || days > MAX_RECOLHA_DAYS) return [];

  return Array.from({ length: days }, (_, offset) => shiftedByDays(from, offset));
}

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

type Group = { concurso: CandidateLoteReadModel["concurso"]; listed: ListedLote[] };

function byOrder(sort: DiscoverySearch["sort"]) {
  const byTitle = (one: Group, other: Group) =>
    collator.compare(one.concurso.titulo, other.concurso.titulo) ||
    one.concurso.id.localeCompare(other.concurso.id);

  if (sort === "publicationDate")
    return (one: Group, other: Group) => {
      const dateOrder =
        other.concurso.publicationDate < one.concurso.publicationDate
          ? -1
          : other.concurso.publicationDate > one.concurso.publicationDate
            ? 1
            : 0;

      return dateOrder || byTitle(one, other);
    };

  return (one: Group, other: Group) => {
    const first = one.concurso.deadline?.getTime() ?? Infinity;
    const second = other.concurso.deadline?.getTime() ?? Infinity;

    return (first === second ? 0 : first < second ? -1 : 1) || byTitle(one, other);
  };
}

export class ListLotesUseCase {
  constructor(
    private readonly dependencies: {
      lotes: LoteRepository;
      recolhas: RecolhaRepository;
      places: PlaceCatalogue;
    },
  ) {}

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

  async execute(context: ListLotesContext, search: DiscoverySearch): Promise<Result<LoteList>> {
    const { lotes, places } = this.dependencies;
    const radius = new RadiusFilter(context.company, places);

    radius.prepareArea();

    const distanceKm = Math.min(
      search.distanceKm ?? context.company.radius,
      context.company.radius,
    );

    const categoriaOptions: readonly CategoriaOfCpv[] = [
      ...(context.company.alvara === undefined ? [] : Alvara.categorias(context.company.alvara)),
      POR_CLASSIFICAR,
    ];

    const offeredCategorias = new Set<CategoriaOfCpv>(categoriaOptions);
    const appliedCategorias = search.categorias.filter((id) => offeredCategorias.has(id));
    const valorFilter = new ValorFilter(search.valor);
    const publicationDateFilter = new PublicationDateFilter(search.publicationDate);
    const deadlineFilter = new DeadlineFilter(search.deadline);
    const estadoFilter = new EstadoFilter(search.estado, context.now);
    const categoriaFilter = new CategoriaFilter(appliedCategorias);

    const candidates = await lotes.findCandidates(
      context.company.id,
      narrowingOf(context.company, search, context.now),
    );

    const knownEntidades = new Map<string, string>();
    const hasRequestedEntidades = search.entidadeIds.length > 0;

    if (hasRequestedEntidades) {
      for (const lote of candidates) {
        knownEntidades.set(lote.concurso.entidadeId, lote.concurso.entidadeDesignacao);
      }

      const missingEntidadeIds = search.entidadeIds.filter((id) => !knownEntidades.has(id));

      if (missingEntidadeIds.length > 0) {
        for (const found of await lotes.findEntidades(missingEntidadeIds)) {
          knownEntidades.set(found.id, found.designacao);
        }
      }
    }

    const appliedEntidadeIds = hasRequestedEntidades
      ? search.entidadeIds.filter((id) => knownEntidades.has(id))
      : [];

    const entidadeFilter = new EntidadeFilter(appliedEntidadeIds);

    const commonPassing: CandidateLoteReadModel[] = [];
    const commonDistances: (number | null)[] = [];
    const lotesByPlace = new Map<string, number>();

    for (const lote of candidates) {
      const distance = radius.distanceKmOf(lote);

      if (!radius.admitsWithDistance(lote, distance)) continue;

      if (distance !== null && distance > distanceKm) continue;

      if (!publicationDateFilter.admits(lote)) continue;

      if (!deadlineFilter.admits(lote)) continue;

      if (!estadoFilter.admits(lote)) continue;

      if (!valorFilter.admits(lote)) continue;

      if (!categoriaFilter.admits(lote)) continue;

      commonPassing.push(lote);
      commonDistances.push(distance);

      if (lote.placeId !== null && entidadeFilter.admits(lote)) {
        lotesByPlace.set(lote.placeId, (lotesByPlace.get(lote.placeId) ?? 0) + 1);
      }
    }

    const placeTree = placeTreeOf(places, radius, lotesByPlace);

    const placeIds = search.placeIds.filter((id) => containsPlace(placeTree, id));
    const placeFilter = new PlaceFilter(placeIds, places);

    const entidadeCounts = new Map<string, { designacao: string; lotes: number }>();
    const groups = new Map<string, Group>();

    for (let i = 0; i < commonPassing.length; i++) {
      const lote = commonPassing[i]!;

      if (!placeFilter.admits(lote)) continue;

      let current = entidadeCounts.get(lote.concurso.entidadeId);

      if (current === undefined) {
        current = { designacao: lote.concurso.entidadeDesignacao, lotes: 1 };
        entidadeCounts.set(lote.concurso.entidadeId, current);
      } else {
        current.lotes += 1;
      }

      if (!entidadeFilter.admits(lote)) continue;

      let group = groups.get(lote.concurso.id);

      if (group === undefined) {
        group = { concurso: lote.concurso, listed: [] };
        groups.set(lote.concurso.id, group);
      }

      group.listed.push(listedLoteOf(lote, radius, places, commonDistances[i]));
    }

    const siblings = new Map<string, CandidateLoteReadModel[]>();

    for (const lote of candidates) {
      const concursoId = lote.concurso.id;

      if (!groups.has(concursoId)) continue;

      const groupSiblings = siblings.get(concursoId);

      if (groupSiblings === undefined) {
        siblings.set(concursoId, [lote]);
      } else {
        groupSiblings.push(lote);
      }
    }

    for (const id of appliedEntidadeIds) {
      if (!entidadeCounts.has(id)) {
        entidadeCounts.set(id, { designacao: knownEntidades.get(id)!, lotes: 0 });
      }
    }

    const entidadeOptions: EntidadeOption[] = [...entidadeCounts]
      .map(([id, { designacao, lotes: count }]) => ({ id, designacao, lotes: count }))
      .sort(
        (one, other) =>
          collator.compare(one.designacao, other.designacao) || one.id.localeCompare(other.id),
      );

    const sortedGroups = [...groups.values()].sort(byOrder(search.sort));
    const ordered: ConcursoGroup[] = [];
    let totalCount = 0;

    for (const { concurso, listed } of sortedGroups) {
      const groupSiblings = siblings.get(concurso.id)!;
      let siblingListed: ListedLote[];

      if (groupSiblings.length === listed.length) {
        siblingListed = listed;
      } else {
        siblingListed = groupSiblings.map(
          (sibling) =>
            listed.find((item) => item.id === sibling.id) ?? listedLoteOf(sibling, radius, places),
        );
      }

      if (listed.length > 1) listed.sort((one, other) => one.numero - other.numero);

      totalCount += listed.length;
      ordered.push({
        facts: concursoFacts(siblingListed),
        concursoId: concurso.id,
        titulo: concurso.titulo,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline === null ? null : concurso.deadline.toISOString(),
        estado: estadoOf(concurso, context.now),
        alterado: concurso.alterado,
        lotes: listed,
      });
    }

    return ok({
      filters: {
        distanceKm,
        valorApplied: valorFilter.applied,
        entidadeIds: appliedEntidadeIds,
        categorias: appliedCategorias,
        placeIds,
      },
      placeTree,
      entidadeOptions,
      categoriaOptions,
      count: totalCount,
      groups: ordered,
      recolhas: await this.recolhaDates(search, context.now),
    });
  }
}
