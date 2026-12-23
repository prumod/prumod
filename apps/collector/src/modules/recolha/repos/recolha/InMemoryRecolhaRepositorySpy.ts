import { Spy } from "@prumod/shared/model";
import type { RecolhaRepository } from "./recolha.repository";
import type { RecolhaItemReadModel, RecolhaReadModel } from "../../domain/recolha.readModel";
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

    return [...this.recolhas.values()]
      .flatMap((recolha) =>
        recolha.empreitadaAnuncios === this.empreitadasOf(recolha.publicationDate)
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

      this.recolhas.set(publicationDate, {
        publicationDate,
        lastOutcome: "failed",
        lastRunAt: at,
        empreitadaAnuncios: existing?.empreitadaAnuncios ?? 0,
        closedAt: existing?.closedAt ?? null,
      });
    });
  }

  saveItem(item: Omit<RecolhaItemReadModel, "attempts">, batch: WriteBatch) {
    this.record("saveItem", item, batch);

    inMemoryBatch(batch).add(this, () => {
      if (!this.recolhas.has(item.publicationDate))
        throw new Error("No recolha row for " + item.publicationDate + ".");

      const key = `${item.fonte}|${item.identificacao}`;
      const existing = this.items.get(key);

      if (existing === undefined) {
        this.items.set(key, { ...item, attempts: 1 });

        return;
      }

      const { status, lastError } =
        item.status === "empreitada" || existing.status === "porLer" ? item : existing;

      this.items.set(key, {
        ...existing,
        link: item.link,
        status,
        lastError,
        attempts: existing.attempts + 1,
        lastAttemptAt: item.lastAttemptAt,
      });
    });
  }

  recordRun(recolha: Omit<RecolhaReadModel, "closedAt" | "empreitadaAnuncios">, batch: WriteBatch) {
    this.record("recordRun", recolha, batch);

    inMemoryBatch(batch).add(this, () => {
      this.recolhas.set(recolha.publicationDate, {
        ...recolha,
        empreitadaAnuncios: this.empreitadasOf(recolha.publicationDate),
        closedAt: this.recolhas.get(recolha.publicationDate)?.closedAt ?? null,
      });
    });
  }

  undoStart(
    before: Pick<RecolhaReadModel, "publicationDate" | "lastOutcome" | "lastRunAt">,
    startedAt: Date,
    batch: WriteBatch,
  ) {
    this.record("undoStart", before, startedAt, batch);

    inMemoryBatch(batch).add(this, () => {
      const existing = this.recolhas.get(before.publicationDate);

      if (
        existing?.lastOutcome === "failed" &&
        existing.lastRunAt.getTime() === startedAt.getTime()
      )
        this.recolhas.set(before.publicationDate, {
          ...existing,
          lastOutcome: before.lastOutcome,
          lastRunAt: before.lastRunAt,
        });
    });
  }

  refreshCount(publicationDate: string, batch: WriteBatch) {
    this.record("refreshCount", publicationDate, batch);

    inMemoryBatch(batch).add(this, () => {
      const existing = this.recolhas.get(publicationDate);

      if (existing !== undefined)
        this.recolhas.set(publicationDate, {
          ...existing,
          empreitadaAnuncios: this.empreitadasOf(publicationDate),
        });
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

  private empreitadasOf(publicationDate: string) {
    return [...this.items.values()].filter(
      (item) => item.publicationDate === publicationDate && item.status === "empreitada",
    ).length;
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
