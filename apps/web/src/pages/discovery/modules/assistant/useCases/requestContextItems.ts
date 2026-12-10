import type { ActionContext } from "../../../../../shared/actions/actions.js";
import type { ContextItem } from "../domain/ContextItem.entity.js";
import type { ContextItemSink } from "../repos/contextItem/contextItem.repository.js";

/**
 * The action context of `comment` and `cite`. A request's guard passes its own sink, so the
 * assistant's items wait for the request's batch; a person's action writes to the repository.
 */
export type ContextActionContext<TCompany> = ActionContext<TCompany> & {
  readonly unsent?: ContextItemSink;
};

/**
 * The comments and citations that the assistant writes in one request, held until the request's
 * one batch stores them with its reply (design «Atomic request»). A cancelled or refused request
 * stores none of them, and each stored item is written in the reply that made it.
 */
export class RequestContextItems implements ContextItemSink {
  private readonly written: ContextItem[] = [];

  constructor(private readonly messageId: string) {}

  async add(item: ContextItem): Promise<void> {
    this.written.push(item.writtenIn(this.messageId));
  }

  items(): readonly ContextItem[] {
    return this.written;
  }
}
