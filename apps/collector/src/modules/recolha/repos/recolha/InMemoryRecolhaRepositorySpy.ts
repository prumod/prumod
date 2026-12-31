import { Spy } from "@prumod/shared/model";
import type { RecolhaRepository } from "./recolha.repository";
import type {
  RecolhaItemReadModel,
  RecolhaItemStatus,
  RecolhaReadModel,
} from "../../domain/recolha.readModel";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";
import { inMemoryBatch } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";
import type { Restorable } from "../../infra/outgoing/writeBatch/InMemoryWriteBatchesSpy";

export class InMemoryRecolhaRepositorySpy
  extends Spy<RecolhaRepository>
  implements RecolhaRepository, Restorable
{
  private readonly recolhas = new Map<string, RecolhaReadModel>();
  private readonly items = new Map<string, RecolhaItemReadModel>();

  async find(publicationDate: string) {
    this.record("find", publicationDate);

    return this.recolhas.get(publicationDate);
  }

  async findItem(fonte: "dr", identificacao: string) {
    this.record("findItem", fonte, identificacao);

    return this.items.get(`${fonte}|${identificacao}`);
  }

  async countItems(publicationDate: string, status: RecolhaItemStatus) {
    this.record("countItems", publicationDate, status);

    return [...this.items.values()].filter(
      (item) => item.publicationDate === publicationDate && item.status === status,
    ).length;
  }

  async porLerReasons(publicationDate: string) {
    this.record("porLerReasons", publicationDate);

    const reasons = new Set<string | null>();

    for (const item of this.items.values())
      if (item.publicationDate === publicationDate && item.status === "porLer")
        reasons.add(item.lastError);

    return [...reasons];
  }

  async staleCountDates() {
    this.record("staleCountDates");

    const empreitadas = (date: string) =>
      [...this.items.values()].filter(
        (item) => item.publicationDate === date && item.status === "empreitada",
      ).length;

    return [...this.recolhas.values()]
      .flatMap((recolha) =>
        recolha.empreitadaAnuncios === empreitadas(recolha.publicationDate)
          ? []
          : [recolha.publicationDate],
      )
      .sort();
  }

  async listPorLer() {
    this.record("listPorLer");

    return [...this.items.values()]
      .filter((item) => item.status === "porLer")
      .sort(
        (one, other) =>
          one.publicationDate.localeCompare(other.publicationDate) ||
          one.identificacao.localeCompare(other.identificacao, "en", { numeric: true }),
      );
  }

  start(publicationDate: string, at: Date, batch: WriteBatch) {
    this.record("start", publicationDate, at, batch);

    inMemoryBatch(batch).add(this, () => {
      const existing = this.recolhas.get(publicationDate);

      if (existing !== undefined && existing.lastRunAt > at) return;

      this.recolhas.set(publicationDate, {
        publicationDate,
        lastOutcome: "failed",
        lastRunAt: at,
        empreitadaAnuncios: existing?.empreitadaAnuncios ?? 0,
        closedAt: existing?.closedAt ?? null,
      });
    });
  }

  saveItem(item: RecolhaItemReadModel, batch: WriteBatch) {
    this.record("saveItem", item, batch);

    inMemoryBatch(batch).add(this, () => {
      if (!this.recolhas.has(item.publicationDate))
        throw new Error("No recolha row for " + item.publicationDate + ".");

      this.items.set(`${item.fonte}|${item.identificacao}`, item);
    });
  }

  recordRun(recolha: Omit<RecolhaReadModel, "closedAt">, markedAt: Date, batch: WriteBatch) {
    this.record("recordRun", recolha, markedAt, batch);

    inMemoryBatch(batch).add(this, () => {
      const existing = this.recolhas.get(recolha.publicationDate);

      if (existing !== undefined && existing.lastRunAt.getTime() !== markedAt.getTime()) return;

      this.recolhas.set(recolha.publicationDate, {
        ...recolha,
        closedAt: existing?.closedAt ?? null,
      });
    });
  }

  recordCount(publicationDate: string, empreitadaAnuncios: number, batch: WriteBatch) {
    this.record("recordCount", publicationDate, empreitadaAnuncios, batch);

    inMemoryBatch(batch).add(this, () => {
      const existing = this.recolhas.get(publicationDate);

      if (existing !== undefined)
        this.recolhas.set(publicationDate, { ...existing, empreitadaAnuncios });
    });
  }

  closeBefore(publicationDate: string, at: Date, batch: WriteBatch) {
    this.record("closeBefore", publicationDate, at, batch);

    inMemoryBatch(batch).add(this, () => {
      for (const recolha of this.recolhas.values())
        if (recolha.publicationDate < publicationDate && recolha.closedAt === null)
          this.recolhas.set(recolha.publicationDate, { ...recolha, closedAt: at });
    });
  }

  snapshot() {
    const recolhas = new Map(this.recolhas);
    const items = new Map(this.items);

    return () => {
      this.recolhas.clear();
      this.items.clear();

      for (const [key, value] of recolhas) this.recolhas.set(key, value);

      for (const [key, value] of items) this.items.set(key, value);
    };
  }
}
