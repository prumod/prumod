import { and, asc, eq } from "drizzle-orm";
import type { Database } from "@prumod/db";
import {
  ContextItem,
  type ContextAuthor,
  type ContextTargets,
} from "../../domain/ContextItem.entity.js";
import {
  contextItemTable,
  contextItemTargetTable,
} from "../../infra/outgoing/drizzle/contextItemTable.server.js";
import type { ContextItemRepository } from "./contextItem.repository.js";

type StoredContextTarget = typeof contextItemTargetTable.$inferSelect;

function targetsOf(rows: readonly StoredContextTarget[]): ContextTargets {
  const loteIds = rows.flatMap((row) => (row.loteId === null ? [] : [row.loteId]));

  return loteIds.length > 0
    ? { kind: "lotes", ids: loteIds }
    : { kind: "places", ids: rows.flatMap((row) => (row.placeId === null ? [] : [row.placeId])) };
}

function toItem(
  row: typeof contextItemTable.$inferSelect,
  targets: readonly StoredContextTarget[],
) {
  return new ContextItem(
    row.id,
    row.companyId,
    // SAFETY: every read below filters by owner_user_id, so a row read here has an owner.
    row.ownerUserId!,
    // SAFETY: the table's author_check allows only these two values.
    row.author as ContextAuthor,
    row.text,
    targetsOf(targets),
    row.createdAt,
    row.updatedAt,
  );
}

/** Reads and writes the items as cairn_web, one `db.batch` for each write. */
export class DrizzleContextItemRepository implements ContextItemRepository {
  constructor(private readonly db: Database) {}

  async add(item: ContextItem) {
    const targets = item.targets.ids.map((id) => ({
      itemId: item.id,
      loteId: item.targets.kind === "lotes" ? id : null,
      placeId: item.targets.kind === "places" ? id : null,
    }));

    await this.db.batch([
      this.db.insert(contextItemTable).values({
        id: item.id,
        companyId: item.companyId,
        ownerUserId: item.ownerUserId,
        kind: item.kind,
        author: item.author,
        text: item.text,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      }),
      this.db.insert(contextItemTargetTable).values(targets),
    ]);
  }

  async save(item: ContextItem) {
    await this.db.batch([
      this.db
        .update(contextItemTable)
        .set({ author: item.author, text: item.text, updatedAt: item.updatedAt })
        .where(this.owned(item.companyId, item.ownerUserId, item.id)),
    ]);
  }

  async find(companyId: string, ownerUserId: string, id: string) {
    const [rows, targets] = await this.db.batch([
      this.db
        .select()
        .from(contextItemTable)
        .where(this.owned(companyId, ownerUserId, id)),
      this.db
        .select({ target: contextItemTargetTable })
        .from(contextItemTargetTable)
        .innerJoin(contextItemTable, eq(contextItemTable.id, contextItemTargetTable.itemId))
        .where(this.owned(companyId, ownerUserId, id)),
    ]);

    const [row] = rows;

    return row === undefined
      ? undefined
      : toItem(
          row,
          targets.map(({ target }) => target),
        );
  }

  async unsentOf(companyId: string, ownerUserId: string) {
    const [rows, targets] = await this.db.batch([
      this.db
        .select()
        .from(contextItemTable)
        .where(this.ownedBy(companyId, ownerUserId))
        .orderBy(asc(contextItemTable.createdAt), asc(contextItemTable.id)),
      this.db
        .select({ target: contextItemTargetTable })
        .from(contextItemTargetTable)
        .innerJoin(contextItemTable, eq(contextItemTable.id, contextItemTargetTable.itemId))
        .where(this.ownedBy(companyId, ownerUserId))
        .orderBy(asc(contextItemTargetTable.id)),
    ]);

    return rows.map((row) =>
      toItem(
        row,
        targets.map(({ target }) => target).filter((target) => target.itemId === row.id),
      ),
    );
  }

  async remove(companyId: string, ownerUserId: string, id: string) {
    await this.db.batch([
      this.db.delete(contextItemTable).where(this.owned(companyId, ownerUserId, id)),
    ]);
  }

  async clearUnsent(companyId: string, ownerUserId: string) {
    await this.db.batch([
      this.db.delete(contextItemTable).where(this.ownedBy(companyId, ownerUserId)),
    ]);
  }

  private ownedBy(companyId: string, ownerUserId: string) {
    return and(
      eq(contextItemTable.companyId, companyId),
      eq(contextItemTable.ownerUserId, ownerUserId),
    );
  }

  private owned(companyId: string, ownerUserId: string, id: string) {
    return and(this.ownedBy(companyId, ownerUserId), eq(contextItemTable.id, id));
  }
}
