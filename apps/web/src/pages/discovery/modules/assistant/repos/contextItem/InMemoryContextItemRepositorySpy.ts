import { Spy } from "@prumod/shared/model";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { ContextItemRepository } from "./contextItem.repository.js";

/** Holds the items in memory, scoped by company and person as DrizzleContextItemRepository is. */
export class InMemoryContextItemRepositorySpy
  extends Spy<ContextItemRepository>
  implements ContextItemRepository
{
  private items: readonly ContextItem[] = [];

  private static ownedBy(companyId: string, ownerUserId: string) {
    return (item: ContextItem) => item.companyId === companyId && item.ownerUserId === ownerUserId;
  }

  async add(item: ContextItem) {
    this.record("add", item);

    this.items = [...this.items, item];
  }

  async save(item: ContextItem) {
    this.record("save", item);

    this.items = this.items.map((stored) => (stored.id === item.id ? item : stored));
  }

  async find(companyId: string, ownerUserId: string, id: string) {
    this.record("find", companyId, ownerUserId, id);

    return this.items.find(
      (item) =>
        item.id === id && InMemoryContextItemRepositorySpy.ownedBy(companyId, ownerUserId)(item),
    );
  }

  async unsentOf(companyId: string, ownerUserId: string) {
    this.record("unsentOf", companyId, ownerUserId);

    return this.items
      .filter(InMemoryContextItemRepositorySpy.ownedBy(companyId, ownerUserId))
      .toSorted((one, other) => one.createdAt.getTime() - other.createdAt.getTime());
  }

  async remove(companyId: string, ownerUserId: string, id: string) {
    this.record("remove", companyId, ownerUserId, id);

    this.items = this.items.filter(
      (item) =>
        !(item.id === id && InMemoryContextItemRepositorySpy.ownedBy(companyId, ownerUserId)(item)),
    );
  }

  async clearUnsent(companyId: string, ownerUserId: string) {
    this.record("clearUnsent", companyId, ownerUserId);

    this.items = this.items.filter(
      (item) => !InMemoryContextItemRepositorySpy.ownedBy(companyId, ownerUserId)(item),
    );
  }
}
