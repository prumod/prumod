import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ParsedAnuncio } from "../../domain/anuncio";
import { FeedUnavailable } from "../../domain/anuncio.source";
import type { AnuncioSource, FeedItem } from "../../domain/anuncio.source";
import type { Clock } from "../../domain/clock";
import { lisbonDate } from "../../domain/clock";
import type { CollectionFailureReason } from "../../domain/collectionFailed.event";
import { Concurso } from "../../domain/concurso.entity";
import type { ConcursoRepository } from "../../domain/concurso.repository";
import { entidadeKey } from "../../domain/entidadeAdjudicante";
import type {
  RecolhaItem,
  RecolhaItemStatus,
  RecolhaRepository,
} from "../../domain/recolha.repository";
import { WriteRejected } from "../../domain/writeBatch";
import type { WriteBatches } from "../../domain/writeBatch";

export type CollectionResult =
  | { readonly outcome: "ok"; readonly publicationDate: string }
  | {
      readonly outcome: "failed";
      readonly publicationDate: string;
      readonly reason: CollectionFailureReason;
    };

/**
 * Reads today's anúncios and stores the empreitadas (PRD #104 story 5, rule 11). Each item is one
 * write batch: a new concurso with its entidade, anúncio and lotes, together with the item's
 * record, so a run that stops halfway leaves no half-stored concurso and reads the rest next time.
 * The run marks the date failed when it starts and records «ok» only when it ends, so a run that
 * stops halfway reads «falhou». An item whose data the database refuses stays «por ler» and the
 * run goes on, so one document cannot block a day.
 */
export class CollectAnunciosUseCase {
  constructor(
    private readonly dependencies: {
      source: AnuncioSource;
      concursos: ConcursoRepository;
      recolhas: RecolhaRepository;
      batches: WriteBatches;
      places: PlaceCatalogue;
      clock: Clock;
      newId: () => string;
    },
  ) {}

  async execute(): Promise<CollectionResult> {
    const { source, recolhas, batches, clock } = this.dependencies;
    const startedAt = clock.now();
    let listing;

    try {
      listing = await source.listToday();
    } catch (error) {
      if (!(error instanceof FeedUnavailable)) throw error;

      const publicationDate = lisbonDate(startedAt);
      const failed = batches.open();

      recolhas.recordRun(
        {
          publicationDate,
          lastOutcome: "failed",
          lastRunAt: startedAt,
          empreitadaAnuncios: await recolhas.countItems(publicationDate, "empreitada"),
        },
        failed,
      );
      await failed.commit();

      return { outcome: "failed", publicationDate, reason: "feedUnavailable" };
    }

    const { publicationDate } = listing;
    const opening = batches.open();

    recolhas.start(publicationDate, startedAt, opening);
    recolhas.closeBefore(publicationDate, startedAt, opening);
    await opening.commit();

    const items = [...listing.items].sort((one, other) =>
      one.identificacao.localeCompare(other.identificacao, "en", { numeric: true }),
    );

    for (const item of items)
      if ((await recolhas.findItem("dr", item.identificacao)) === undefined)
        await this.collect(item);

    const finished = batches.open();

    recolhas.recordRun(
      {
        publicationDate,
        lastOutcome: "ok",
        lastRunAt: clock.now(),
        empreitadaAnuncios: await recolhas.countItems(publicationDate, "empreitada"),
      },
      finished,
    );
    await finished.commit();
    await listing.confirm();

    return { outcome: "ok", publicationDate };
  }

  private async collect(item: FeedItem) {
    const { source, places } = this.dependencies;
    const read = await source.read(item);

    switch (read.kind) {
      case "outroContrato":
        return this.record(item, "outroContrato", null);
      case "unreadable":
        return this.record(item, "porLer", read.reason);
      case "empreitada": {
        const reason = Concurso.notMergedYet(read.anuncio, places);

        if (reason !== null) return this.record(item, "porLer", reason);

        return this.open(item, read.anuncio);
      }
    }
  }

  private async open(item: FeedItem, anuncio: ParsedAnuncio) {
    const { concursos, places, clock, newId, batches } = this.dependencies;
    const known = await concursos.findByAnuncio("dr", anuncio.identificacao);

    if (known !== undefined) {
      known.applyAnuncio(anuncio);

      return this.record(item, "empreitada", null);
    }

    const key = entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw);
    const existing = await concursos.findEntidade(key);

    const concurso = Concurso.fromFirstAnuncio(anuncio, {
      entidade: { ...key, id: existing?.id ?? newId() },
      places,
      collectedAt: clock.now(),
      newId,
    });

    const batch = batches.open();

    concursos.saveNew(concurso, batch);
    this.dependencies.recolhas.saveItem(this.itemRecord(item, "empreitada", null), batch);

    try {
      await batch.commit();
    } catch (error) {
      if (!(error instanceof WriteRejected)) throw error;

      // Only the SQLSTATE: the stored reason never quotes the anúncio.
      await this.record(item, "porLer", "writeRejected " + error.sqlState);
    }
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
