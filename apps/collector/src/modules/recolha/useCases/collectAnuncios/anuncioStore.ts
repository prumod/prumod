import { Exception } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { AnuncioRead, ParsedAnuncio } from "../../domain/anuncio";
import type { Clock } from "../../domain/clock";
import type { AlteracaoCycle, Concurso } from "../../domain/Concurso.entity";
import { Concurso as ConcursoEntity } from "../../domain/Concurso.entity";
import type { CpvTable } from "../../domain/cpvTable";
import { entidadeKey } from "../../domain/entidadeAdjudicante";
import { WriteConflict, WriteRejected, WriteStale } from "../../domain/writeBatch.unitOfWork";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";
import type { FeedItem } from "../../infra/outgoing/anuncioSource/anuncio.source";
import type { ConcursoRepository } from "../../repos/concurso/concurso.repository";
import type { RecolhaItemReadModel, RecolhaItemStatus } from "../../domain/recolha.readModel";
import type { RecolhaRepository } from "../../repos/recolha/recolha.repository";

/**
 * An anúncio whose own concurso and the concurso of the anúncio it alters are two: joining them
 * would need a concurso deleted, which the repository cannot do. The item stays «por ler» until an
 * operator decides what to do with it, and the run goes on with the other items.
 */
export class AnuncioBridgesConcursos extends Exception("AnuncioBridgesConcursos")<{
  message: string;
}> {
  constructor() {
    super({ message: "O anúncio liga dois concursos que a recolha guarda separados." });
  }
}

/**
 * Stores what the source read of one feed item: a concurso opened or joined by an empreitada
 * anúncio, with the item's record in the same batch, or the record alone. The hourly run and the
 * replay of the «por ler» items both store through it.
 */
export class AnuncioStore {
  constructor(
    private readonly dependencies: {
      concursos: ConcursoRepository;
      recolhas: RecolhaRepository;
      batches: WriteBatches;
      places: PlaceCatalogue;
      cpvTable: CpvTable;
      clock: Clock;
      newId: () => string;
    },
  ) {}

  /**
   * Stores one read; "unavailable" when the source could not fetch the item this time, which
   * stores nothing.
   */
  async store(item: FeedItem, read: AnuncioRead): Promise<"collected" | "unavailable"> {
    switch (read.kind) {
      case "unavailable":
        return "unavailable";
      case "outroContrato":
        await this.record(item, "outroContrato", null);
        break;
      case "unreadable":
        await this.record(item, "porLer", read.reason);
        break;
      case "empreitada":
        await this.merge(item, read.anuncio);
        break;
    }

    return "collected";
  }

  private joiningContext() {
    const { places, cpvTable, clock, newId } = this.dependencies;

    return { places, cpvTable, collectedAt: clock.now(), newId };
  }

  /** Joins the anúncio to its concurso, or opens one: every empreitada anúncio is merged. */
  private async merge(item: FeedItem, anuncio: ParsedAnuncio): Promise<void> {
    const { concursos } = this.dependencies;
    const bySelf = await concursos.findByAnuncio("dr", anuncio.identificacao);

    const byAltered =
      anuncio.alters === null
        ? undefined
        : await concursos.findByAnuncio("dr", anuncio.alters.identificacao);

    if (bySelf !== undefined && byAltered !== undefined && bySelf.id !== byAltered.id)
      return this.refuse(item, new AnuncioBridgesConcursos());

    const known = bySelf ?? byAltered;

    return known === undefined ? this.open(item, anuncio) : this.join(item, anuncio, known);
  }

  private async join(item: FeedItem, anuncio: ParsedAnuncio, known: Concurso) {
    const { concursos, recolhas, batches } = this.dependencies;
    const result = known.applyAnuncio(anuncio, this.joiningContext());

    if (!result.isOk) return this.refuse(item, result.error);

    const joined = result.value;

    if (joined === known) return this.record(item, "empreitada", null);

    const batch = batches.open();

    concursos.save(joined, batch);
    recolhas.saveItem(this.itemRecord(item, "empreitada", null), batch);

    try {
      await batch.commit();
    } catch (error) {
      if (error instanceof WriteRejected) return this.setAside(item, error);

      // Another run changed the concurso since it was read: the anúncio joins it as it is now. Each
      // new try means that another write was stored, so the tries end when the other runs do.
      if (error instanceof WriteStale) return this.merge(item, anuncio);

      throw error;
    }
  }

  private async open(item: FeedItem, anuncio: ParsedAnuncio) {
    const { concursos, newId, batches, recolhas } = this.dependencies;
    const key = entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw);
    const existing = await concursos.findEntidade(key);

    const opened = ConcursoEntity.fromFirstAnuncio(anuncio, {
      ...this.joiningContext(),
      entidade: { ...key, id: existing?.id ?? newId() },
    });

    if (!opened.isOk) return this.refuse(item, opened.error);

    const batch = batches.open();

    concursos.saveNew(opened.value, batch);
    recolhas.saveItem(this.itemRecord(item, "empreitada", null), batch);

    try {
      await batch.commit();
    } catch (error) {
      if (error instanceof WriteRejected) return this.setAside(item, error);

      if (!(error instanceof WriteConflict)) throw error;

      // Another run stored this anúncio first: it is collected. Any other conflict fails the run,
      // and the next run reads the item again.
      const stored = await concursos.findByAnuncio("dr", anuncio.identificacao);
      const again = stored?.applyAnuncio(anuncio, this.joiningContext());

      if (again === undefined || !again.isOk || again.value !== stored) throw error;

      return this.record(item, "empreitada", null);
    }
  }

  /** The domain refuses the anúncio: it stays «por ler» with the refusal's reason. */
  private refuse(item: FeedItem, exception: AnuncioBridgesConcursos | AlteracaoCycle) {
    return this.record(
      item,
      "porLer",
      exception.match({
        AnuncioBridgesConcursos: () => "bridgesConcursos",
        AlteracaoCycle: () => "alteracaoCycle",
      }),
    );
  }

  /** The database refused the anúncio's data: it stays «por ler» and the run goes on. */
  private setAside(item: FeedItem, error: WriteRejected) {
    // Only the SQLSTATE: the stored reason never quotes the anúncio.
    return this.record(item, "porLer", "writeRejected " + error.sqlState);
  }

  private async record(item: FeedItem, status: RecolhaItemStatus, lastError: string | null) {
    const batch = this.dependencies.batches.open();

    this.dependencies.recolhas.saveItem(this.itemRecord(item, status, lastError), batch);
    await batch.commit();
  }

  private itemRecord(
    item: FeedItem,
    status: RecolhaItemStatus,
    lastError: string | null,
  ): Omit<RecolhaItemReadModel, "attempts"> {
    const now = this.dependencies.clock.now();

    return {
      fonte: "dr",
      identificacao: item.identificacao,
      publicationDate: item.publicationDate,
      link: item.link,
      status,
      lastError,
      firstSeenAt: now,
      lastAttemptAt: now,
    };
  }
}
