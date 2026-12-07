import { and, asc, eq } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { Citation } from "../../domain/Citation.value.js";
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

/** The content a row holds. A citation row was checked by its table's check, so its origin is complete. */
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
  );
}

/** Reads and writes the items as cairn_web, one `db.batch` for each write. */
export class DrizzleContextItemRepository implements ContextItemRepository {
  constructor(private readonly db: Database) {}

  async add(item: ContextItem) {
    const row = {
      id: item.id,
      companyId: item.companyId,
      ownerUserId: item.ownerUserId,
      kind: item.kind,
      author: item.author,
      text: item.text,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };

    if (item.content.kind === "citation") {
      const { source, value: excerpt } = item.content.citation;

      await this.db.batch([
        this.db.insert(contextItemTable).values({
          ...row,
          concursoId: source.concursoId,
          anuncioId: source.anuncioId,
          loteId: source.loteId,
          field: source.field,
          excerpt,
        }),
      ]);

      return;
    }

    const { targets } = item.content;

    await this.db.batch([
      this.db.insert(contextItemTable).values(row),
      this.db.insert(contextItemTargetTable).values(
        targets.ids.map((id) => ({
          itemId: item.id,
          loteId: targets.kind === "lotes" ? id : null,
          placeId: targets.kind === "places" ? id : null,
        })),
      ),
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
