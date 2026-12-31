import type {
  RecolhaItemReadModel,
  RecolhaItemStatus,
  RecolhaReadModel,
} from "../../domain/recolha.readModel";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";

export interface RecolhaRepository {
  find(publicationDate: string): Promise<RecolhaReadModel | undefined>;
  findItem(fonte: "dr", identificacao: string): Promise<RecolhaItemReadModel | undefined>;
  countItems(publicationDate: string, status: RecolhaItemStatus): Promise<number>;
  porLerReasons(publicationDate: string): Promise<(string | null)[]>;
  staleCountDates(): Promise<string[]>;
  listPorLer(): Promise<RecolhaItemReadModel[]>;
  start(publicationDate: string, at: Date, batch: WriteBatch): void;
  saveItem(item: RecolhaItemReadModel, batch: WriteBatch): void;
  recordRun(recolha: Omit<RecolhaReadModel, "closedAt">, markedAt: Date, batch: WriteBatch): void;
  recordCount(publicationDate: string, empreitadaAnuncios: number, batch: WriteBatch): void;
  closeBefore(publicationDate: string, at: Date, batch: WriteBatch): void;
}
