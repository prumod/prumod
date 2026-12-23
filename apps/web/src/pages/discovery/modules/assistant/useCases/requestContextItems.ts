import type { ActionContext } from "../../../../../shared/actions/actions.js";
import type { ContextItem } from "../domain/ContextItem.entity.js";
import type { ContextItemSink } from "../repos/contextItem/contextItem.repository.js";

export type ContextActionContext<TCompany> = ActionContext<TCompany> & {
  readonly unsent?: ContextItemSink;
};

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
