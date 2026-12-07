import type { Result } from "@prumod/shared/model";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { ContextItemSent } from "../../domain/exceptions/contextItemSent.exception.js";

/**
 * Where an item is written when a request does not commit it itself: the repository, or a
 * request's list of items that its one batch writes (design «Atomic request»).
 */
export type ContextItemSink = {
  add(item: ContextItem): Promise<void>;
};

/**
 * The comments and citations a person prepared. Every read and write names the company and the
 * person, so one person never reaches another's items.
 */
export interface ContextItemRepository {
  /** Stores a new item with its targets and its links to messages. */
  add(item: ContextItem): Promise<void>;

  /**
   * Replaces the text, the author, the written-in link and the edit time of a stored item; its
   * targets never change. Refused with ContextItemSent when a request has sent the item meanwhile;
   * an item that is not the person's, or is gone, is left as it is.
   */
  save(item: ContextItem): Promise<Result<void, ContextItemSent>>;

  /** The person's item with this id, or undefined when they have none. */
  find(companyId: string, ownerUserId: string, id: string): Promise<ContextItem | undefined>;

  /** The person's items not yet sent, oldest first. */
  unsentOf(companyId: string, ownerUserId: string): Promise<ContextItem[]>;

  /** The person's items that went with a message, to show with the conversation. */
  sentOf(companyId: string, ownerUserId: string): Promise<ContextItem[]>;

  /**
   * Removes the person's unsent item. Refused with ContextItemSent when it was sent; another
   * person's item, or a missing one, is left as it is.
   */
  remove(
    companyId: string,
    ownerUserId: string,
    id: string,
  ): Promise<Result<void, ContextItemSent>>;

  /** Removes every item the person has not sent. */
  clearUnsent(companyId: string, ownerUserId: string): Promise<void>;
}
