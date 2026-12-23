export type RecolhaReadModel = {
  readonly publicationDate: string;
  readonly lastOutcome: "ok" | "failed";
  readonly lastRunAt: Date;
  readonly empreitadaAnuncios: number;
  readonly closedAt: Date | null;
};

export const recolhaItemStatuses = ["empreitada", "outroContrato", "porLer"] as const;

export type RecolhaItemStatus = (typeof recolhaItemStatuses)[number];

export type RecolhaItemReadModel = {
  readonly fonte: "dr";
  readonly identificacao: string;
  readonly publicationDate: string;
  readonly link: string;
  readonly status: RecolhaItemStatus;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly firstSeenAt: Date;
  readonly lastAttemptAt: Date;
};
