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
import { Distance } from "../../domain/Distance.value.js";
import type { LoteRepository, Narrowing, NearestConcursos } from "./lote.repository.js";

/**
 * Holds the lotes and concursos in memory and narrows nothing: it returns every one, as the
 * contract allows. The manual categorias come from the in-memory categoria repository it shares.
 */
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

    return this.lotes
      .filter((lote) => wanted.has(lote.id))
      .map((lote) => ({
        ...this.forCompany(companyId, lote),
        plataforma: this.concursos.find((each) => each.id === lote.concurso.id)?.plataforma ?? null,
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
  ): Promise<PublicLoteReadModel[]> {
    this.record("findByTitleWords", words, nearest);

    const matching = this.lotes.filter((lote) => titleHoldsWords(lote.concurso.titulo, words));

    const distanceOf = (lote: PublicLoteReadModel) =>
      lote.latitude === null || lote.longitude === null
        ? Infinity
        : Distance.between(nearest.to, { latitude: lote.latitude, longitude: lote.longitude });

    const nearestDistances = matching.reduce(
      (byConcurso, lote) =>
        byConcurso.set(
          lote.concurso.id,
          Math.min(byConcurso.get(lote.concurso.id) ?? Infinity, distanceOf(lote)),
        ),
      new Map<string, number>(),
    );

    const kept = new Set(
      [...nearestDistances]
        .toSorted(([oneId, one], [otherId, other]) =>
          one === other ? oneId.localeCompare(otherId) : one - other,
        )
        .slice(0, nearest.limit)
        .map(([id]) => id),
    );

    return matching.filter((lote) => kept.has(lote.concurso.id));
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

    return this.concursos
      .filter((concurso) => wanted.has(concurso.id))
      .map((concurso) => ({
        id: concurso.id,
        titulo: concurso.titulo,
        anuncios: concurso.anuncios.map((anuncio) => ({ id: anuncio.id, numero: anuncio.numero })),
        lotes: this.lotes
          .filter((lote) => lote.concurso.id === concurso.id)
          .map((lote) => ({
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
