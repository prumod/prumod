import { err, Exception, ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { FeedUnavailable } from "../../infra/outgoing/anuncioSource/anuncio.source";
import type { AnuncioSource, FeedItem } from "../../infra/outgoing/anuncioSource/anuncio.source";
import type { Clock } from "../../domain/clock";
import type { CpvTable } from "../../domain/cpvTable";
import { lisbonDate } from "../../domain/clock";
import { CollectionRun } from "../../domain/collectionRun";
import type { CollectionOutcome, CollectionRunFailureReason } from "../../domain/collectionRun";
import type { ConcursoRepository } from "../../repos/concurso/concurso.repository";
import type { CpvTableStateRepository } from "../../repos/cpvTableState/cpvTableState.repository";
import { AnuncioStore } from "./anuncioStore";
import { CategoriaRecomputeService } from "./categoriaRecompute";
import type { RecolhaRepository } from "../../repos/recolha/recolha.repository";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";

export class CollectionFeedUnavailable extends Exception("CollectionFeedUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "O feed do Diário da República não estava disponível." });
  }
}

export class CollectionAnuncioUnavailable extends Exception("CollectionAnuncioUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "Um anúncio do dia não pôde ser lido nesta execução." });
  }
}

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
  ) {
    this.store = new AnuncioStore(dependencies);
  }

  private readonly store: AnuncioStore;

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

    if (before !== undefined) {
      const marking = batches.open();

      recolhas.start(today, startedAt, marking);
      await marking.commit();
    }

    await new CategoriaRecomputeService(this.dependencies).run();

    const started = CollectionRun.start(today);
    let listing;

    try {
      listing = await source.listToday();
    } catch (error) {
      if (!(error instanceof FeedUnavailable)) {
        await this.recordRun(today, "failed", startedAt, startedAt);

        throw error;
      }

      return this.finish(
        CollectionRun.next(started, { type: "feedUnavailable" }),
        startedAt,
        startedAt,
      );
    }

    const { publicationDate } = listing;
    const listed = CollectionRun.next(started, { type: "listed", publicationDate });
    const opening = batches.open();

    recolhas.start(publicationDate, startedAt, opening);
    recolhas.closeBefore(publicationDate, startedAt, opening);

    if (publicationDate !== today && before !== undefined)
      recolhas.recordRun(
        {
          publicationDate: today,
          lastOutcome: before.lastOutcome,
          lastRunAt: before.lastRunAt,
          empreitadaAnuncios: before.empreitadaAnuncios,
        },
        startedAt,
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

    const result = await this.finish(collected, clock.now(), startedAt);

    if (result.outcome === "ok") await listing.confirm();

    return result;
  }

  private async finish(run: CollectionRun, at: Date, markedAt: Date): Promise<CollectionOutcome> {
    if (run.phase !== "finished") throw new Error(`A ${run.phase} collection run has no result`);

    await this.recordRun(run.result.publicationDate, run.result.outcome, at, markedAt);

    return run.result;
  }

  private async recordRun(
    publicationDate: string,
    lastOutcome: "ok" | "failed",
    at: Date,
    markedAt: Date,
  ) {
    const { recolhas, batches } = this.dependencies;
    const batch = batches.open();

    recolhas.recordRun(
      {
        publicationDate,
        lastOutcome,
        lastRunAt: at,
        empreitadaAnuncios: await recolhas.countItems(publicationDate, "empreitada"),
      },
      markedAt,
      batch,
    );
    await batch.commit();
  }

  private async collect(item: FeedItem) {
    return this.store.store(item, await this.dependencies.source.read(item));
  }
}
