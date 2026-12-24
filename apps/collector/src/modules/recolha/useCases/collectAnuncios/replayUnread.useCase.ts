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

export class ReplayAnuncioUnavailable extends Exception("ReplayAnuncioUnavailable")<{
  message: string;
}> {
  constructor() {
    super({ message: "Um anúncio por ler não pôde ser lido nesta repetição." });
  }
}

export class ReplayAnuncioStillUnread extends Exception("ReplayAnuncioStillUnread")<{
  message: string;
}> {
  constructor() {
    super({ message: "Ficaram anúncios por ler depois da repetição." });
  }
}

export type ReplayException = ReplayAnuncioUnavailable | ReplayAnuncioStillUnread;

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

    await this.refreshCounts(await recolhas.staleCountDates());

    const items = await recolhas.listPorLer();
    let unavailable = 0;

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
