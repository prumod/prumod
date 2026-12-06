import type { ContextItem } from "../../domain/ContextItem.entity.js";

/**
 * The comments a person prepared. Every read and write names the company and the person, so one
 * person never reaches another's items.
 */
export interface ContextItemRepository {
  /** Stores a new item with its targets. */
  add(item: ContextItem): Promise<void>;

  /** Replaces the text and the edit time of a stored item; its targets never change. */
  save(item: ContextItem): Promise<void>;

  /** The person's item with this id, or undefined when they have none. */
  find(companyId: string, ownerUserId: string, id: string): Promise<ContextItem | undefined>;

  /** The person's items not yet sent, oldest first. */
  unsentOf(companyId: string, ownerUserId: string): Promise<ContextItem[]>;

  remove(companyId: string, ownerUserId: string, id: string): Promise<void>;

  /** Removes every item the person has not sent. */
  clearUnsent(companyId: string, ownerUserId: string): Promise<void>;
}
