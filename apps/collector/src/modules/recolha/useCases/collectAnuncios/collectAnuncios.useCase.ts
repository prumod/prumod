import { err, Exception, ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ParsedAnuncio } from "../../domain/anuncio";
import { FeedUnavailable } from "../../infra/outgoing/anuncioSource/anuncio.source";
import type { AnuncioSource, FeedItem } from "../../infra/outgoing/anuncioSource/anuncio.source";
import type { Clock } from "../../domain/clock";
import type { CpvTable } from "../../domain/cpvTable";
import { lisbonDate } from "../../domain/clock";
import { CollectionRun } from "../../domain/collectionRun";
import type { CollectionOutcome, CollectionRunFailureReason } from "../../domain/collectionRun";
import { Concurso } from "../../domain/Concurso.entity";
import type { ConcursoRepository } from "../../repos/concurso/concurso.repository";
import type { CpvTableStateRepository } from "../../repos/cpvTableState/cpvTableState.repository";
import { CategoriaRecomputeService } from "./categoriaRecompute";
import { entidadeKey } from "../../domain/entidadeAdjudicante";
import type {
  RecolhaItem,
  RecolhaItemStatus,
  RecolhaRepository,
} from "../../repos/recolha/recolha.repository";
import { WriteConflict, WriteRejected } from "../../domain/writeBatch.unitOfWork";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";

/** A run that could not list the feed: the next run reads it again. */
export class CollectionFeedUnavailable extends Exception("CollectionFeedUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "O feed do Diário da República não estava disponível." });
  }
}

/** A run that could not fetch an anúncio of the day: the next run reads it again. */
export class CollectionAnuncioUnavailable extends Exception("CollectionAnuncioUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "Um anúncio do dia não pôde ser lido nesta execução." });
  }
}

/** A run that stored an anúncio the parser could not read: the day reads «falhou». */
export class CollectionAnuncioUnreadable extends Exception("CollectionAnuncioUnreadable")<{
  message: string;
}> {
  constructor() {
    super({ message: "Um anúncio do dia não tem um texto legível." });
  }
}

export type CollectionRunException =
  | CollectionFeedUnavailable
  | CollectionAnuncioUnavailable
  | CollectionAnuncioUnreadable;

const failureOf: Record<CollectionRunFailureReason, () => CollectionRunException> = {
  feedUnavailable: () => new CollectionFeedUnavailable(),
  anuncioUnavailable: () => new CollectionAnuncioUnavailable(),
  anuncioUnreadable: () => new CollectionAnuncioUnreadable(),
};

/**
 * Reads today's anúncios and stores the empreitadas (PRD #104 story 5, rule 11). Each item is one
 * write batch: a new concurso with its entidade, anúncio and lotes, together with the item's
 * record, so a run that stops halfway leaves no half-stored concurso and reads the rest next time.
 * The run marks the date failed when it starts, before it lists the feed when the date already has
 * a row, and records «ok» only when it ends, so a run that stops halfway reads «falhou». An item
 * whose data the database refuses stays «por ler» and the run goes on, so one document cannot block
 * a day. An item the source cannot fetch this time stays unrecorded: the run stores the others,
 * then fails, and the next run reads it again. `CollectionRun` decides each run's result.
 */
export class CollectAnunciosUseCase {
  constructor(
    private readonly dependencies: {
      source: AnuncioSource;
      concursos: ConcursoRepository;
      recolhas: RecolhaRepository;
      batches: WriteBatches;
      cpvState: CpvTableStateRepository;
      places: PlaceCatalogue;
      cpvTable: CpvTable;
      clock: Clock;
      newId: () => string;
    },
  ) {}

  /** One run as a result: the publication date of the feed it stored, or why the run failed. */
  async execute(): Promise<Result<{ readonly publicationDate: string }, CollectionRunException>> {
    const outcome = await this.run();

    if (outcome.outcome === "ok") return ok({ publicationDate: outcome.publicationDate });

    return err(failureOf[outcome.reason]());
  }

  private async run(): Promise<CollectionOutcome> {
    const { source, recolhas, batches, clock } = this.dependencies;
    const startedAt = clock.now();
    const today = lisbonDate(startedAt);
    const before = await recolhas.find(today);

    // From here on, a run that stops, even killed, leaves today «falhou», whatever an earlier run
    // recorded. Without a row for today none is created yet: the feed may still list an earlier
    // day, and the collector cannot delete a row.
    if (before !== undefined) {
      const marking = batches.open();

      recolhas.start(today, startedAt, marking);
      await marking.commit();
    }

    // The first work of a run, after the date reads «falhou»: a changed CPV table gives the lotes
    // their categorias again before anything new is stored.
    await new CategoriaRecomputeService(this.dependencies).run();

    const started = CollectionRun.start(today);
    let listing;

    try {
      listing = await source.listToday();
    } catch (error) {
      if (!(error instanceof FeedUnavailable)) {
        await this.recordRun(today, "failed", startedAt);

        throw error;
      }

      return this.finish(CollectionRun.next(started, { type: "feedUnavailable" }), startedAt);
    }

    const { publicationDate } = listing;
    const listed = CollectionRun.next(started, { type: "listed", publicationDate });
    const opening = batches.open();

    recolhas.start(publicationDate, startedAt, opening);
    recolhas.closeBefore(publicationDate, startedAt, opening);

    // The feed still lists another day: today's row reads again as the earlier run left it.
    if (publicationDate !== today && before !== undefined)
      recolhas.recordRun(
        {
          publicationDate: today,
          lastOutcome: before.lastOutcome,
          lastRunAt: before.lastRunAt,
          empreitadaAnuncios: before.empreitadaAnuncios,
        },
        opening,
      );

    await opening.commit();

    const items = [...listing.items].sort((one, other) =>
      one.identificacao.localeCompare(other.identificacao, "en", { numeric: true }),
    );

    let unavailable = 0;

    for (const item of items)
      if (
        (await recolhas.findItem("dr", item.identificacao)) === undefined &&
        (await this.collect(item)) === "unavailable"
      )
        unavailable += 1;

    const collected = CollectionRun.next(listed, {
      type: "collected",
      unavailableItems: unavailable,
      porLerReasons: await recolhas.porLerReasons(publicationDate),
    });

    const result = await this.finish(collected, clock.now());

    if (result.outcome === "ok") await listing.confirm();

    return result;
  }

  /** Records the result of a finished run on its date. */
  private async finish(run: CollectionRun, at: Date): Promise<CollectionOutcome> {
    if (run.phase !== "finished") throw new Error(`A ${run.phase} collection run has no result`);

    await this.recordRun(run.result.publicationDate, run.result.outcome, at);

    return run.result;
  }

  private async recordRun(publicationDate: string, lastOutcome: "ok" | "failed", at: Date) {
    const { recolhas, batches } = this.dependencies;
    const batch = batches.open();

    recolhas.recordRun(
      {
        publicationDate,
        lastOutcome,
        lastRunAt: at,
        empreitadaAnuncios: await recolhas.countItems(publicationDate, "empreitada"),
      },
      batch,
    );
    await batch.commit();
  }

  /** Reads and stores one item; "unavailable" when the source could not fetch it this time. */
  private async collect(item: FeedItem): Promise<"collected" | "unavailable"> {
    const read = await this.dependencies.source.read(item);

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
        await this.store(item, read.anuncio);
        break;
    }

    return "collected";
  }

  /** The concurso that holds this anúncio, or the anúncio it alters. */
  private async locate(anuncio: ParsedAnuncio) {
    const { concursos } = this.dependencies;

    return (
      (await concursos.findByAnuncio("dr", anuncio.identificacao)) ??
      (anuncio.alters === null
        ? undefined
        : await concursos.findByAnuncio("dr", anuncio.alters.identificacao))
    );
  }

  private joiningContext() {
    const { places, cpvTable, clock, newId } = this.dependencies;

    return { places, cpvTable, collectedAt: clock.now(), newId };
  }

  /** Joins the anúncio to its concurso, or opens one: every empreitada anúncio is merged. */
  private async store(item: FeedItem, anuncio: ParsedAnuncio) {
    const known = await this.locate(anuncio);

    return known === undefined ? this.open(item, anuncio) : this.join(item, anuncio, known);
  }

  private async join(item: FeedItem, anuncio: ParsedAnuncio, known: Concurso) {
    const { concursos, recolhas, batches } = this.dependencies;
    const joined = known.applyAnuncio(anuncio, this.joiningContext());

    if (joined === known) return this.record(item, "empreitada", null);

    const batch = batches.open();

    concursos.save(joined, batch);
    recolhas.saveItem(this.itemRecord(item, "empreitada", null), batch);

    // A conflict here means another run changed the concurso: it fails this run, which reads the
    // item again next time.
    try {
      await batch.commit();
    } catch (error) {
      if (error instanceof WriteRejected) return this.setAside(item, error);

      throw error;
    }
  }

  private async open(item: FeedItem, anuncio: ParsedAnuncio) {
    const { concursos, newId, batches, recolhas } = this.dependencies;
    const key = entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw);
    const existing = await concursos.findEntidade(key);

    const concurso = Concurso.fromFirstAnuncio(anuncio, {
      ...this.joiningContext(),
      entidade: { ...key, id: existing?.id ?? newId() },
    });

    const batch = batches.open();

    concursos.saveNew(concurso, batch);
    recolhas.saveItem(this.itemRecord(item, "empreitada", null), batch);

    try {
      await batch.commit();
    } catch (error) {
      if (error instanceof WriteRejected) return this.setAside(item, error);

      if (!(error instanceof WriteConflict)) throw error;

      // Another run stored this anúncio first: it is collected. Any other conflict fails the run,
      // and the next run reads the item again.
      const stored = await this.locate(anuncio);

      if (stored === undefined || stored.applyAnuncio(anuncio, this.joiningContext()) !== stored)
        throw error;

      return this.record(item, "empreitada", null);
    }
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
  ): RecolhaItem {
    const now = this.dependencies.clock.now();

    return {
      fonte: "dr",
      identificacao: item.identificacao,
      publicationDate: item.publicationDate,
      link: item.link,
      status,
      attempts: 1,
      lastError,
      firstSeenAt: now,
      lastAttemptAt: now,
    };
  }
}
