import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Database } from "@prumod/db";
import type { BatchItem } from "drizzle-orm/batch";
import { err, ok, type Result } from "@prumod/shared/model";
import { Citation } from "../../domain/Citation.value.js";
import { ContextItemSent } from "../../domain/exceptions/contextItemSent.exception.js";
import { CitationSource, type CitableField } from "../../domain/CitationSource.value.js";
import {
  ContextItem,
  type ContextAuthor,
  type ContextContent,
  type ContextTargets,
} from "../../domain/ContextItem.entity.js";
import {
  contextItemTable,
  contextItemTargetTable,
} from "../../infra/outgoing/drizzle/contextItemTable.server.js";
import type { ContextItemRepository } from "./contextItem.repository.js";

type StoredContextTarget = typeof contextItemTargetTable.$inferSelect;

type StoredContextItem = typeof contextItemTable.$inferSelect;

function targetsOf(rows: readonly StoredContextTarget[]): ContextTargets {
  const loteIds = rows.flatMap((row) => (row.loteId === null ? [] : [row.loteId]));

  return loteIds.length > 0
    ? { kind: "lotes", ids: loteIds }
    : { kind: "places", ids: rows.flatMap((row) => (row.placeId === null ? [] : [row.placeId])) };
}

function contentOf(
  row: StoredContextItem,
  targets: readonly StoredContextTarget[],
): ContextContent {
  if (row.kind === "citation") {
    // SAFETY: context_item_citation_check gives a citation row its concurso, anúncio, field and excerpt.
    const source = CitationSource.make({
      field: row.field as CitableField,
      concursoId: row.concursoId!,
      anuncioId: row.anuncioId!,
      loteId: row.loteId,
    });

    return { kind: "citation", citation: Citation.make({ source, excerpt: row.excerpt! }) };
  }

  return { kind: "comment", targets: targetsOf(targets) };
}

function toItem(row: StoredContextItem, targets: readonly StoredContextTarget[]) {
  return new ContextItem(
    row.id,
    row.companyId,
    // SAFETY: every read below filters by owner_user_id, so a row read here has an owner.
    row.ownerUserId!,
    // SAFETY: the table's author_check allows only these two values.
    row.author as ContextAuthor,
    row.text,
    contentOf(row, targets),
    row.createdAt,
    row.updatedAt,
    row.writtenInMessageId,
    row.sentWithMessageId,
  );
}

export function contextItemInserts(
  db: Database,
  item: ContextItem,
): [BatchItem<"pg">, ...BatchItem<"pg">[]] {
  const row = {
    id: item.id,
    companyId: item.companyId,
    ownerUserId: item.ownerUserId,
    kind: item.kind,
    author: item.author,
    text: item.text,
    writtenInMessageId: item.writtenInMessageId,
    sentWithMessageId: item.sentWithMessageId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };

  if (item.content.kind === "citation") {
    const { source, value: excerpt } = item.content.citation;

    return [
      db.insert(contextItemTable).values({
        ...row,
        concursoId: source.concursoId,
        anuncioId: source.anuncioId,
        loteId: source.loteId,
        field: source.field,
        excerpt,
      }),
    ];
  }

  const { targets } = item.content;

  return [
    db.insert(contextItemTable).values(row),
    db.insert(contextItemTargetTable).values(
      targets.ids.map((id) => ({
        itemId: item.id,
        loteId: targets.kind === "lotes" ? id : null,
        placeId: targets.kind === "places" ? id : null,
      })),
    ),
  ];
}

export class DrizzleContextItemRepository implements ContextItemRepository {
  constructor(private readonly db: Database) {}

  async add(item: ContextItem) {
    await this.db.batch(contextItemInserts(this.db, item));
  }

  async save(item: ContextItem): Promise<Result<void, ContextItemSent>> {
    const [updated] = await this.db.batch([
      this.db
        .update(contextItemTable)
        .set({
          author: item.author,
          text: item.text,
          writtenInMessageId: item.writtenInMessageId,
          updatedAt: item.updatedAt,
        })
        .where(this.unsentOwned(item.companyId, item.ownerUserId, item.id))
        .returning({ id: contextItemTable.id }),
    ]);

    return updated.length > 0
      ? ok(undefined)
      : this.refusalIfSent(item.companyId, item.ownerUserId, item.id);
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
    return this.listOf(this.unsentBy(companyId, ownerUserId));
  }

  async sentOf(companyId: string, ownerUserId: string) {
    return this.listOf(
      and(this.ownedBy(companyId, ownerUserId), isNotNull(contextItemTable.sentWithMessageId)),
    );
  }

  async remove(
    companyId: string,
    ownerUserId: string,
    id: string,
  ): Promise<Result<void, ContextItemSent>> {
    const [deleted] = await this.db.batch([
      this.db
        .delete(contextItemTable)
        .where(this.unsentOwned(companyId, ownerUserId, id))
        .returning({ id: contextItemTable.id }),
    ]);

    return deleted.length > 0 ? ok(undefined) : this.refusalIfSent(companyId, ownerUserId, id);
  }

  async clearUnsent(companyId: string, ownerUserId: string) {
    await this.db.batch([
      this.db.delete(contextItemTable).where(this.unsentBy(companyId, ownerUserId)),
    ]);
  }

  private async listOf(where: ReturnType<typeof and>) {
    const [rows, targets] = await this.db.batch([
      this.db
        .select()
        .from(contextItemTable)
        .where(where)
        .orderBy(asc(contextItemTable.createdAt), asc(contextItemTable.id)),
      this.db
        .select({ target: contextItemTargetTable })
        .from(contextItemTargetTable)
        .innerJoin(contextItemTable, eq(contextItemTable.id, contextItemTargetTable.itemId))
        .where(where)
        .orderBy(asc(contextItemTargetTable.id)),
    ]);

    const targetsByItem = new Map<string, StoredContextTarget[]>();

    for (const { target } of targets) {
      const list = targetsByItem.get(target.itemId);

      if (list === undefined) {
        targetsByItem.set(target.itemId, [target]);
      } else {
        list.push(target);
      }
    }

    return rows.map((row) => toItem(row, targetsByItem.get(row.id) ?? []));
  }

  private ownedBy(companyId: string, ownerUserId: string) {
    return and(
      eq(contextItemTable.companyId, companyId),
      eq(contextItemTable.ownerUserId, ownerUserId),
    );
  }

  private unsentBy(companyId: string, ownerUserId: string) {
    return and(this.ownedBy(companyId, ownerUserId), isNull(contextItemTable.sentWithMessageId));
  }

  private owned(companyId: string, ownerUserId: string, id: string) {
    return and(this.ownedBy(companyId, ownerUserId), eq(contextItemTable.id, id));
  }

  private unsentOwned(companyId: string, ownerUserId: string, id: string) {
    return and(this.owned(companyId, ownerUserId, id), isNull(contextItemTable.sentWithMessageId));
  }

  private async refusalIfSent(
    companyId: string,
    ownerUserId: string,
    id: string,
  ): Promise<Result<void, ContextItemSent>> {
    const stored = await this.find(companyId, ownerUserId, id);

    return stored !== undefined && !stored.isUnsent ? err(new ContextItemSent()) : ok(undefined);
  }
}
