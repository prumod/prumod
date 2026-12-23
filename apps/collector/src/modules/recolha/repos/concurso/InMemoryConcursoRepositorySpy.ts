import { Spy } from "@prumod/shared/model";
import type { Concurso } from "../../domain/Concurso.entity";
import type { CpvTable } from "../../domain/cpvTable";
import type { ConcursoRepository } from "./concurso.repository";
import type { EntidadeAdjudicanteReadModel } from "../../domain/entidadeAdjudicante.readModel";
import type { EntidadeKey } from "../../domain/entidadeAdjudicante";
import { WriteConflict, WriteRejected, WriteStale } from "../../domain/writeBatch.unitOfWork";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";
import { inMemoryBatch } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import type { Restorable } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";

/** The SQLSTATE PostgreSQL gives the first value of `concurso` its columns cannot hold, if any. */
function rejectedBy(concurso: Concurso): string | null {
  // JSON writes a NUL character as \u0000; a printed backslash before it would be written \\.
  if (/(?:^|[^\\])(?:\\\\)*\\u0000/.test(JSON.stringify(concurso.props))) return "22021";

  const numeros = concurso.props.lotes.map((lote) => lote.numero);

  if (numeros.some((numero) => numero > 32_767)) return "22003";

  if (numeros.some((numero) => numero < 1)) return "23514";

  return null;
}

export class InMemoryConcursoRepositorySpy
  extends Spy<ConcursoRepository>
  implements ConcursoRepository, Restorable
{
  private readonly stored = new Map<string, Concurso>();
  private readonly entidades = new Map<string, EntidadeAdjudicanteReadModel>();
  private lostConnection: Error | null = null;
  /** Counts the saves: the version of a stored concurso is the number of the save that stored it. */
  private saves = 0;

  /** Test control: from now on, saving a concurso fails with `error`, as a lost connection does. */
  failSavesWith(error: Error) {
    this.lostConnection = error;
  }

  async findByAnuncio(fonte: "dr", identificacao: string) {
    this.record("findByAnuncio", fonte, identificacao);

    return [...this.stored.values()].find((concurso) => concurso.hasAnuncio(fonte, identificacao));
  }

  async findEntidade(key: EntidadeKey) {
    this.record("findEntidade", key);

    return [...this.entidades.values()].find((entidade) =>
      key.nipc === null
        ? entidade.nipc === null && entidade.designacaoNormalizada === key.designacaoNormalizada
        : entidade.nipc === key.nipc,
    );
  }

  saveNew(concurso: Concurso, batch: WriteBatch) {
    this.record("saveNew", concurso, batch);

    inMemoryBatch(batch).add(this, () => {
      if (this.lostConnection !== null) throw this.lostConnection;

      const rejected = rejectedBy(concurso);

      if (rejected !== null) throw new WriteRejected(rejected);

      // Each unique key of the database: 23505 when a row already holds it.
      const numeros = concurso.props.lotes.map((lote) => lote.numero);

      if (new Set(numeros).size !== numeros.length) throw new WriteConflict("23505");

      if (this.stored.has(concurso.id)) throw new WriteConflict("23505");

      for (const anuncio of concurso.props.anuncios)
        if (this.findByAnuncioNow(anuncio.fonte, anuncio.identificacao))
          throw new WriteConflict("23505");

      const entidade = concurso.props.entidade;
      const existing = this.entidades.get(entidade.id);

      const clash = [...this.entidades.values()].find(
        (other) =>
          other.id !== entidade.id &&
          (entidade.nipc === null
            ? other.nipc === null && other.designacaoNormalizada === entidade.designacaoNormalizada
            : other.nipc === entidade.nipc),
      );

      if (clash !== undefined) throw new WriteConflict("23505");

      // As the database's upsert does: an existing entidade keeps its key and takes the new names.
      this.entidades.set(
        entidade.id,
        existing === undefined
          ? entidade
          : {
              ...existing,
              nipcRaw: entidade.nipcRaw,
              nipcFlag: entidade.nipcFlag,
              designacao: entidade.designacao,
            },
      );
      this.keep(concurso);
    });
  }

  save(concurso: Concurso, batch: WriteBatch) {
    this.record("save", concurso, batch);

    inMemoryBatch(batch).add(this, () => {
      if (this.lostConnection !== null) throw this.lostConnection;

      const rejected = rejectedBy(concurso);

      if (rejected !== null) throw new WriteRejected(rejected);

      const current = this.stored.get(concurso.id);

      if (current === undefined || concurso.version === null)
        throw new Error("A concurso that was never saved cannot be updated.");

      if (current.version !== concurso.version) throw new WriteStale();

      const numeros = concurso.props.lotes.map((lote) => lote.numero);

      if (new Set(numeros).size !== numeros.length) throw new WriteConflict("23505");

      // The partial unique key: one current anúncio per concurso.
      if (concurso.props.anuncios.filter((anuncio) => anuncio.isCurrent).length > 1)
        throw new WriteConflict("23505");

      for (const anuncio of concurso.props.anuncios)
        for (const other of this.stored.values())
          if (other.id !== concurso.id && other.hasAnuncio(anuncio.fonte, anuncio.identificacao))
            throw new WriteConflict("23505");

      this.keep(concurso);
    });
  }

  async recomputeCategoriasCpv(table: CpvTable, batch: WriteBatch) {
    this.record("recomputeCategoriasCpv", table, batch);

    inMemoryBatch(batch).add(this, () => {
      // The concurso's own row does not change, so neither does its version.
      for (const [id, concurso] of this.stored)
        this.stored.set(id, concurso.withCategoriasOfCpv(table).committed(concurso.version!));
    });
  }

  /** Every stored concurso, for tests that count them. */
  all(): readonly Concurso[] {
    return [...this.stored.values()];
  }

  private keep(concurso: Concurso) {
    this.saves += 1;
    this.stored.set(concurso.id, concurso.committed(String(this.saves)));
  }

  private findByAnuncioNow(fonte: "dr", identificacao: string) {
    return [...this.stored.values()].some((concurso) => concurso.hasAnuncio(fonte, identificacao));
  }

  snapshot() {
    const stored = new Map(this.stored);
    const entidades = new Map(this.entidades);

    return () => {
      this.stored.clear();
      this.entidades.clear();

      for (const [key, value] of stored) this.stored.set(key, value);

      for (const [key, value] of entidades) this.entidades.set(key, value);
    };
  }
}
