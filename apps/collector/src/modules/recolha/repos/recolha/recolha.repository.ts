import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

/** The latest run for one publication date. */
export type Recolha = {
  readonly publicationDate: string;
  readonly lastOutcome: "ok" | "failed";
  readonly lastRunAt: Date;
  readonly empreitadaAnuncios: number;
  /** Set when a run sees the feed on a later day. */
  readonly closedAt: Date | null;
};

export const recolhaItemStatuses = ["empreitada", "outroContrato", "porLer"] as const;

export type RecolhaItemStatus = (typeof recolhaItemStatuses)[number];

/** One feed item the recolha has seen. Nothing in it comes from the anúncio's text. */
export type RecolhaItem = {
  readonly fonte: "dr";
  readonly identificacao: string;
  readonly publicationDate: string;
  readonly link: string;
  readonly status: RecolhaItemStatus;
  readonly attempts: number;
  /** Why a `porLer` item was not merged; a short code, never anúncio content. */
  readonly lastError: string | null;
  readonly firstSeenAt: Date;
  readonly lastAttemptAt: Date;
};

export interface RecolhaRepository {
  find(publicationDate: string): Promise<Recolha | undefined>;
  findItem(fonte: "dr", identificacao: string): Promise<RecolhaItem | undefined>;
  countItems(publicationDate: string, status: RecolhaItemStatus): Promise<number>;
  /** The distinct `lastError` codes of the date's «por ler» items. */
  porLerReasons(publicationDate: string): Promise<(string | null)[]>;
  /** The dates whose count of empreitadas differs from the number of their empreitada items. */
  staleCountDates(): Promise<string[]>;
  /** Every «por ler» item, whatever its date, oldest first: by date, then by IdIncm. */
  listPorLer(): Promise<RecolhaItem[]>;
  /**
   * Marks the date's run failed, creating its row when missing, so a run that stops before
   * `recordRun` reads «falhou» even after an earlier run that went well. Keeps the count.
   */
  start(publicationDate: string, at: Date, batch: WriteBatch): void;
  /** Inserts or replaces the item. The date's row must exist. */
  saveItem(item: RecolhaItem, batch: WriteBatch): void;
  /** Records the outcome of a run; creates the date's row when missing. */
  recordRun(recolha: Omit<Recolha, "closedAt">, batch: WriteBatch): void;
  /** Sets `closedAt` on every open date before `publicationDate`. */
  closeBefore(publicationDate: string, at: Date, batch: WriteBatch): void;
}
