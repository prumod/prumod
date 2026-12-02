import type { Concurso } from "../domain/concurso.entity";
import type { ConcursoRepository } from "../domain/concurso.repository";
import type { EntidadeAdjudicante, EntidadeKey } from "../domain/entidadeAdjudicante";
import type { WriteBatch } from "../domain/writeBatch";
import { inMemoryBatch } from "./writeBatch.fake";
import type { Restorable } from "./writeBatch.fake";

export class InMemoryConcursoRepository implements ConcursoRepository, Restorable {
  private readonly stored = new Map<string, Concurso>();
  private readonly entidades = new Map<string, EntidadeAdjudicante>();

  async findByAnuncio(fonte: "dr", identificacao: string) {
    return [...this.stored.values()].find((concurso) => concurso.hasAnuncio(fonte, identificacao));
  }

  async findEntidade(key: EntidadeKey) {
    return [...this.entidades.values()].find((entidade) =>
      key.nipc === null
        ? entidade.nipc === null && entidade.designacaoNormalizada === key.designacaoNormalizada
        : entidade.nipc === key.nipc,
    );
  }

  saveNew(concurso: Concurso, batch: WriteBatch) {
    inMemoryBatch(batch).add(this, () => {
      if (this.stored.has(concurso.id)) throw new Error("The concurso already exists.");

      for (const anuncio of concurso.props.anuncios)
        if (this.findByAnuncioNow(anuncio.fonte, anuncio.identificacao))
          throw new Error("The anúncio " + anuncio.identificacao + " already exists.");

      const entidade = concurso.props.entidade;
      const existing = this.entidades.get(entidade.id);

      const clash = [...this.entidades.values()].find(
        (other) =>
          other.id !== entidade.id &&
          (entidade.nipc === null
            ? other.nipc === null && other.designacaoNormalizada === entidade.designacaoNormalizada
            : other.nipc === entidade.nipc),
      );

      if (clash !== undefined) throw new Error("Another entidade has the same key.");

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
      this.stored.set(concurso.id, concurso);
    });
  }

  /** Every stored concurso, for tests that count them. */
  all(): readonly Concurso[] {
    return [...this.stored.values()];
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
