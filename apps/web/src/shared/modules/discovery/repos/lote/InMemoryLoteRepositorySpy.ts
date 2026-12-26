import { Spy } from "@prumod/shared/model";
import type {
  CandidateLoteReadModel,
  ComparisonLoteReadModel,
  PublicLoteReadModel,
} from "../../domain/candidateLote.readModel.js";
import type {
  ConcursoReadModel,
  ConcursoWithLotesReadModel,
} from "../../domain/concurso.readModel.js";
import { titleHoldsWords } from "../../domain/concursoName.js";
import type { ConcursoSummaryReadModel } from "../../domain/concursoSummary.readModel.js";
import type { EntidadeReadModel } from "../../domain/entidade.readModel.js";
import type { InMemoryLoteCategoriaRepositorySpy } from "../loteCategoria/InMemoryLoteCategoriaRepositorySpy.js";
import { distanceOf, groupedBy, insideTheRadius, lotesReadOf } from "../../domain/titleSearch.js";
import type { LoteRepository, Narrowing } from "./lote.repository.js";
import type { NearestConcursos } from "../../domain/titleSearch.js";
import type { TitleMatchesReadModel } from "../../domain/titleMatches.readModel.js";

export class InMemoryLoteRepositorySpy extends Spy<LoteRepository> implements LoteRepository {
  constructor(
    private readonly lotes: readonly PublicLoteReadModel[] = [],
    private readonly concursos: readonly ConcursoReadModel[] = [],
    private readonly categorias?: InMemoryLoteCategoriaRepositorySpy,
  ) {
    super();
  }

  private forCompany(companyId: string, lote: PublicLoteReadModel): CandidateLoteReadModel {
    return { ...lote, categoriaManual: this.categorias?.categoriaOf(companyId, lote.id) ?? null };
  }

  async findCandidates(companyId: string, narrowing: Narrowing) {
    this.record("findCandidates", companyId, narrowing);

    return this.lotes.map((lote) => this.forCompany(companyId, lote));
  }

  async findLotes(companyId: string, ids: readonly string[]): Promise<ComparisonLoteReadModel[]> {
    this.record("findLotes", companyId, ids);

    const wanted = new Set(ids);

    const plataformaByConcurso = new Map(
      this.concursos.map((concurso) => [concurso.id, concurso.plataforma] as const),
    );

    return this.lotes
      .filter((lote) => wanted.has(lote.id))
      .map((lote) => ({
        ...this.forCompany(companyId, lote),
        plataforma: plataformaByConcurso.get(lote.concurso.id) ?? null,
      }));
  }

  async findEntidades(ids: readonly string[]): Promise<EntidadeReadModel[]> {
    this.record("findEntidades", ids);

    if (ids.length === 0) return [];

    const wanted = new Set(ids);
    const found = new Map<string, string>();

    for (const lote of this.lotes) {
      if (wanted.has(lote.concurso.entidadeId)) {
        found.set(lote.concurso.entidadeId, lote.concurso.entidadeDesignacao);
      }
    }

    return [...found].map(([id, designacao]) => ({ id, designacao }));
  }

  async findByTitleWords(
    words: readonly string[],
    nearest: NearestConcursos,
  ): Promise<TitleMatchesReadModel> {
    this.record("findByTitleWords", words, nearest);

    const concursos = [
      ...groupedBy(
        this.lotes.filter((lote) => titleHoldsWords(lote.concurso.titulo, words)),
        (lote) => lote.concurso.id,
      ),
    ].map(([id, lotes]) => ({
      id,
      lotes,
      outside: lotes.some((lote) => insideTheRadius(lote, nearest)) ? 0 : 1,
      distance: Math.min(...lotes.map((lote) => distanceOf(lote, nearest) ?? Infinity)),
    }));

    const kept = concursos
      .toSorted(
        (one, other) =>
          one.outside - other.outside ||
          (one.distance === other.distance ? 0 : one.distance - other.distance) ||
          one.id.localeCompare(other.id),
      )
      .slice(0, nearest.limit);

    const read = kept.flatMap((concurso) => lotesReadOf(concurso.lotes, nearest));

    return {
      lotes: read,
      omittedLotes:
        kept.reduce((total, concurso) => total + concurso.lotes.length, 0) - read.length,
    };
  }

  async findConcurso(
    companyId: string,
    concursoId: string,
  ): Promise<ConcursoWithLotesReadModel | null> {
    this.record("findConcurso", companyId, concursoId);

    const concurso = this.concursos.find((each) => each.id === concursoId);

    if (concurso === undefined) return null;

    return {
      concurso,
      lotes: this.lotes
        .filter((lote) => lote.concurso.id === concursoId)
        .map((lote) => this.forCompany(companyId, lote)),
    };
  }

  async findConcursoSummaries(ids: readonly string[]): Promise<ConcursoSummaryReadModel[]> {
    this.record("findConcursoSummaries", ids);

    const wanted = new Set(ids);
    const lotesByConcurso = new Map<string, PublicLoteReadModel[]>();

    for (const lote of this.lotes) {
      if (!wanted.has(lote.concurso.id)) continue;

      const list = lotesByConcurso.get(lote.concurso.id);

      if (list === undefined) {
        lotesByConcurso.set(lote.concurso.id, [lote]);
      } else {
        list.push(lote);
      }
    }

    return this.concursos
      .filter((concurso) => wanted.has(concurso.id))
      .map((concurso) => ({
        id: concurso.id,
        titulo: concurso.titulo,
        anuncios: concurso.anuncios.map((anuncio) => ({ id: anuncio.id, numero: anuncio.numero })),
        lotes: (lotesByConcurso.get(concurso.id) ?? []).map((lote) => ({
          id: lote.id,
          numero: lote.numero,
          placeKind: lote.placeKind,
          placeId: lote.placeId,
          distritoCode: lote.distritoCode,
          latitude: lote.latitude,
          longitude: lote.longitude,
        })),
      }));
  }

  async findLote(loteId: string): Promise<PublicLoteReadModel | null> {
    this.record("findLote", loteId);

    return this.lotes.find((lote) => lote.id === loteId) ?? null;
  }
}
