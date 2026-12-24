import type { Result } from "@prumod/shared/model";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { ContextItemSent } from "../../domain/exceptions/contextItemSent.exception.js";

export type ContextItemSink = {
  add(item: ContextItem): Promise<void>;
};

export interface ContextItemRepository {
  add(item: ContextItem): Promise<void>;

  save(item: ContextItem): Promise<Result<void, ContextItemSent>>;

  find(companyId: string, ownerUserId: string, id: string): Promise<ContextItem | undefined>;

  unsentOf(companyId: string, ownerUserId: string): Promise<ContextItem[]>;

  sentOf(companyId: string, ownerUserId: string): Promise<ContextItem[]>;

  remove(
    companyId: string,
    ownerUserId: string,
    id: string,
  ): Promise<Result<void, ContextItemSent>>;

  clearUnsent(companyId: string, ownerUserId: string): Promise<void>;
}
