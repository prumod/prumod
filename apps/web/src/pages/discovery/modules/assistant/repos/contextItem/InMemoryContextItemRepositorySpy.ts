import { Spy } from "@prumod/shared/model";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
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

  private loadable(companyId: string, ownerUserId: string) {
    const owned = InMemoryContextItemRepositorySpy.ownedBy(companyId, ownerUserId);

    return (item: ContextItem) => owned(item) && !this.orphaned.has(item.id);
  }

  async add(item: ContextItem) {
    this.record("add", item);

    this.items = [...this.items, item];
  }

  async save(item: ContextItem) {
    this.record("save", item);

    const mine = this.loadable(item.companyId, item.ownerUserId);

    this.items = this.items.map((stored) => {
      if (stored.id !== item.id || !mine(stored)) return stored;

      const saved = stored.edit(item.text, item.updatedAt);

      return saved.isOk ? saved.value : stored;
    });
  }

  async find(companyId: string, ownerUserId: string, id: string) {
    this.record("find", companyId, ownerUserId, id);

    return this.items.find((item) => item.id === id && this.loadable(companyId, ownerUserId)(item));
  }

  async unsentOf(companyId: string, ownerUserId: string) {
    this.record("unsentOf", companyId, ownerUserId);

    return this.items
      .filter(this.loadable(companyId, ownerUserId))
      .toSorted(
        (one, other) =>
          one.createdAt.getTime() - other.createdAt.getTime() || (one.id < other.id ? -1 : 1),
      );
  }

  async remove(companyId: string, ownerUserId: string, id: string) {
    this.record("remove", companyId, ownerUserId, id);

    this.items = this.items.filter(
      (item) => !(item.id === id && this.loadable(companyId, ownerUserId)(item)),
    );
  }

  async clearUnsent(companyId: string, ownerUserId: string) {
    this.record("clearUnsent", companyId, ownerUserId);

    this.items = this.items.filter((item) => !this.loadable(companyId, ownerUserId)(item));
  }
}
