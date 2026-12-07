import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";

/**
 * Where an item is written when a request does not commit it itself: the repository, or a
 * request's list of items that its one batch writes (design «Atomic request»).
 */
export type ContextItemSink = {
  add(item: ContextItem): Promise<void>;
};

/**
 * The action context of `comment` and `cite`. A request's guard passes its own sink, so the
 * assistant's items wait for the request's batch; a person's action writes to the repository.
 */
export type ContextActionContext<TCompany> = ActionContext<TCompany> & {
  readonly unsent?: ContextItemSink;
};

/**
 * The comments and citations a person prepared. Every read and write names the company and the
 * person, so one person never reaches another's items.
 */
export interface ContextItemRepository {
  /** Stores a new item with its targets and its links to messages. */
  add(item: ContextItem): Promise<void>;

  /** Replaces the text, the author, the written-in link and the edit time of a stored item; its targets never change. */
  save(item: ContextItem): Promise<void>;

  /** The person's item with this id, or undefined when they have none. */
  find(companyId: string, ownerUserId: string, id: string): Promise<ContextItem | undefined>;

  /** The person's items not yet sent, oldest first. */
  unsentOf(companyId: string, ownerUserId: string): Promise<ContextItem[]>;

  /** The person's items that went with a message, to show with the conversation. */
  sentOf(companyId: string, ownerUserId: string): Promise<ContextItem[]>;

  remove(companyId: string, ownerUserId: string, id: string): Promise<void>;

  /** Removes every item the person has not sent. */
  clearUnsent(companyId: string, ownerUserId: string): Promise<void>;
}
