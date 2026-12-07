import { err, Exception, ok } from "@prumod/shared/model";
import type { Result } from "@prumod/shared/model";
import type { Clock } from "../../domain/clock";
import type { CpvTable } from "../../domain/cpvTable";
import type { WriteBatches } from "../../domain/writeBatch.unitOfWork";
import type { AnuncioSource } from "../../infra/outgoing/anuncioSource/anuncio.source";
import type { ConcursoRepository } from "../../repos/concurso/concurso.repository";
import type { RecolhaRepository } from "../../repos/recolha/recolha.repository";
import type { PlaceCatalogue } from "@prumod/shared/places";
import { AnuncioStore } from "./anuncioStore";

/** An item of the replay that the source could not fetch this time: the next replay reads it again. */
export class ReplayAnuncioUnavailable extends Exception("ReplayAnuncioUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "Um anúncio por ler não pôde ser lido nesta repetição." });
  }
}

/** The replay read every item, but some are still «por ler»: the parser or the database refuses them. */
export class ReplayAnuncioStillUnread extends Exception("ReplayAnuncioStillUnread")<{
  message: string;
}> {
  constructor() {
    super({ message: "Ficaram anúncios por ler depois da repetição." });
  }
}

export type ReplayException = ReplayAnuncioUnavailable | ReplayAnuncioStillUnread;

/**
 * Reads again every «por ler» item the recolha stored, whatever its date, oldest first, and stores
 * it as the hourly run does: an alteração joins its concurso and an empreitada opens one. Each
 * date's count of empreitadas is refreshed, so its state reads as it would have; its last outcome
 * stays as it was; a date counted wrongly by an interrupted replay is counted again at the start.
 * The result is ok only when no item is left «por ler».
 */
export class ReplayUnreadUseCase {
  private readonly store: AnuncioStore;

  constructor(
    private readonly dependencies: {
      source: AnuncioSource;
      concursos: ConcursoRepository;
      recolhas: RecolhaRepository;
      batches: WriteBatches;
      places: PlaceCatalogue;
      cpvTable: CpvTable;
      clock: Clock;
      newId: () => string;
    },
  ) {
    this.store = new AnuncioStore(dependencies);
  }

  async execute(): Promise<Result<{ readonly replayed: number }, ReplayException>> {
    const { source, recolhas } = this.dependencies;

    // A replay that stopped halfway may have stored items without counting their date.
    await this.refreshCounts(await recolhas.staleCountDates());

    const items = await recolhas.listPorLer();
    let unavailable = 0;

    // The items come oldest first, so a date's items are together: count each date as soon as its
    // items are stored, and a later failure leaves the earlier dates right.
    for (const date of [...new Set(items.map((item) => item.publicationDate))]) {
      for (const previous of items.filter((item) => item.publicationDate === date)) {
        const item = {
          identificacao: previous.identificacao,
          link: previous.link,
          publicationDate: previous.publicationDate,
        };

        if ((await this.store.store(item, await source.read(item), previous)) === "unavailable")
          unavailable += 1;
      }

      await this.refreshCounts([date]);
    }

    if (unavailable > 0) return err(new ReplayAnuncioUnavailable());

    if ((await recolhas.listPorLer()).length > 0) return err(new ReplayAnuncioStillUnread());

    return ok({ replayed: items.length });
  }

  /** The date's empreitadas now include the replayed ones; its outcome and run time stay. */
  private async refreshCounts(dates: readonly string[]) {
    const { recolhas, batches } = this.dependencies;

    for (const date of dates) {
      const recolha = await recolhas.find(date);

      if (recolha === undefined) continue;

      const batch = batches.open();

      recolhas.recordRun(
        {
          publicationDate: date,
          lastOutcome: recolha.lastOutcome,
          lastRunAt: recolha.lastRunAt,
          empreitadaAnuncios: await recolhas.countItems(date, "empreitada"),
        },
        batch,
      );
      await batch.commit();
    }
  }
}
