/** The latest run for one publication date. */
export type RecolhaReadModel = {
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
export type RecolhaItemReadModel = {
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
