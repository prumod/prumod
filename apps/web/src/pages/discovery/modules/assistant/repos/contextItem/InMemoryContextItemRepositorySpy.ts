import { err, ok, Spy, type Result } from "@prumod/shared/model";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import { ContextItemSent } from "../../domain/exceptions/contextItemSent.exception.js";
import type { ContextItemRepository } from "./contextItem.repository.js";

/** Holds the items in memory, scoped by company and person as DrizzleContextItemRepository is. */
export class InMemoryContextItemRepositorySpy
  extends Spy<ContextItemRepository>
  implements ContextItemRepository
{
  private items: readonly ContextItem[] = [];

  /** The items whose owner's account was removed: stored, and loadable by no one. */
  private orphaned: ReadonlySet<string> = new Set();

  private static ownedBy(companyId: string, ownerUserId: string) {
    return (item: ContextItem) => item.companyId === companyId && item.ownerUserId === ownerUserId;
  }

  /** What removing the person's account does: their items stay and no one can load them. */
  anonymizeOwner(ownerUserId: string): void {
    this.orphaned = new Set([
      ...this.orphaned,
      ...this.items.filter((item) => item.ownerUserId === ownerUserId).map((item) => item.id),
    ]);
  }

  /** What removing the company does: its items go with it. */
  removeCompany(companyId: string): void {
    this.items = this.items.filter((item) => item.companyId !== companyId);
  }

  /** The items stored for every person, loadable or not. */
  storedCount() {
    return this.items.length;
  }

  /** The stored items whose owner's account was removed: loadable by no one. */
  orphanedCount() {
    return this.items.filter((item) => this.orphaned.has(item.id)).length;
  }

  private loadable(companyId: string, ownerUserId: string) {
    const owned = InMemoryContextItemRepositorySpy.ownedBy(companyId, ownerUserId);

    return (item: ContextItem) => owned(item) && !this.orphaned.has(item.id);
  }

  async add(item: ContextItem) {
    this.record("add", item);

    this.items = [...this.items, item];
  }

  /**
   * The context items of one turn, written as its batch writes them: the new items, and the
   * person's unsent items that the turn sends with its message (only those of that person).
   * Called by the conversation store, not by a use case, so it is not a recorded call.
   */
  attachTurn(turn: {
    readonly companyId: string;
    readonly ownerUserId: string;
    readonly messageId: string;
    readonly added: readonly ContextItem[];
    readonly sentIds: readonly string[];
  }): void {
    const sent = new Set(turn.sentIds);
    const owned = InMemoryContextItemRepositorySpy.ownedBy(turn.companyId, turn.ownerUserId);

    this.items = [
      ...this.items.map((item) =>
        sent.has(item.id) && owned(item) && item.isUnsent ? item.sendWith(turn.messageId) : item,
      ),
      ...turn.added,
    ];
  }

  /**
   * Reverter's item rules, as the conversation store's batch applies them: the items sent with the
   * reverted message return to unsent unless a discarded reply wrote them; the items written in a
   * discarded reply, and the items sent with a later message, are deleted. Not a recorded call.
   */
  applyRevert(turn: {
    readonly companyId: string;
    readonly ownerUserId: string;
    readonly revertedMessageId: string | undefined;
    readonly laterMessageIds: readonly string[];
    readonly fromMessageIds: readonly string[];
  }): void {
    const owned = this.loadable(turn.companyId, turn.ownerUserId);
    const later = new Set(turn.laterMessageIds);
    const from = new Set(turn.fromMessageIds);

    const discarded = (item: ContextItem) =>
      (item.sentWithMessageId !== null && later.has(item.sentWithMessageId)) ||
      (item.writtenInMessageId !== null && from.has(item.writtenInMessageId));

    const returning = (item: ContextItem) =>
      item.sentWithMessageId === turn.revertedMessageId &&
      (item.writtenInMessageId === null || !from.has(item.writtenInMessageId));

    this.items = this.items
      .filter((item) => !(owned(item) && discarded(item)))
      .map((item) => (owned(item) && returning(item) ? item.returnToUnsent() : item));
  }

  /**
   * «Nova conversa»'s item rules: the items sent with the conversation's messages go; the unsent
   * items stay, and the assistant's unsent ones are no longer written in a reply. Not a recorded call.
   */
  applyNewConversation(companyId: string, ownerUserId: string): void {
    const owned = this.loadable(companyId, ownerUserId);

    this.items = this.items
      .filter((item) => !(owned(item) && item.sentWithMessageId !== null))
      .map((item) => (owned(item) && item.writtenInMessageId !== null ? item.leaveReply() : item));
  }

  async save(item: ContextItem): Promise<Result<void, ContextItemSent>> {
    this.record("save", item);

    const mine = this.loadable(item.companyId, item.ownerUserId);

    if (this.items.some((stored) => stored.id === item.id && mine(stored) && !stored.isUnsent))
      return err(new ContextItemSent());

    this.items = this.items.map((stored) => {
      if (stored.id !== item.id || !mine(stored)) return stored;

      const saved = stored.edit(item.text, item.updatedAt);

      return saved.isOk ? saved.value : stored;
    });

    return ok(undefined);
  }

  async find(companyId: string, ownerUserId: string, id: string) {
    this.record("find", companyId, ownerUserId, id);

    return this.items.find((item) => item.id === id && this.loadable(companyId, ownerUserId)(item));
  }

  async unsentOf(companyId: string, ownerUserId: string) {
    this.record("unsentOf", companyId, ownerUserId);

    return this.listOf((item) => this.loadable(companyId, ownerUserId)(item) && item.isUnsent);
  }

  async sentOf(companyId: string, ownerUserId: string) {
    this.record("sentOf", companyId, ownerUserId);

    return this.listOf((item) => this.loadable(companyId, ownerUserId)(item) && !item.isUnsent);
  }

  /** The stored items that match, oldest first, as the Drizzle adapter orders them. */
  private listOf(matches: (item: ContextItem) => boolean): ContextItem[] {
    return this.items
      .filter(matches)
      .toSorted(
        (one, other) =>
          one.createdAt.getTime() - other.createdAt.getTime() || (one.id < other.id ? -1 : 1),
      );
  }

  async remove(
    companyId: string,
    ownerUserId: string,
    id: string,
  ): Promise<Result<void, ContextItemSent>> {
    this.record("remove", companyId, ownerUserId, id);

    const mine = this.loadable(companyId, ownerUserId);

    if (this.items.some((item) => item.id === id && mine(item) && !item.isUnsent))
      return err(new ContextItemSent());

    this.items = this.items.filter((item) => !(item.id === id && mine(item)));

    return ok(undefined);
  }

  async clearUnsent(companyId: string, ownerUserId: string) {
    this.record("clearUnsent", companyId, ownerUserId);

    this.items = this.items.filter(
      (item) => !(this.loadable(companyId, ownerUserId)(item) && item.isUnsent),
    );
  }
}
