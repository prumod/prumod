import { and, eq, gt, isNotNull } from "drizzle-orm";
import { session, user } from "@prumod/db/schema/auth";
import type { Database } from "@prumod/db";
import { conversationTable, userAccessTable } from "./tables.ts";

export type ConversationHeader = {
  readonly id: string;
  readonly companyId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type ConversationRead =
  | { readonly outcome: "unauthorized" }
  | { readonly outcome: "notFound" }
  | { readonly outcome: "found"; readonly header: ConversationHeader };

type ConversationColumns = {
  readonly conversationId: string | null;
  readonly companyId: string | null;
  readonly createdAt: Date | null;
  readonly updatedAt: Date | null;
};

const headerOf = (row: ConversationColumns): ConversationHeader | undefined =>
  row.conversationId === null ||
  row.companyId === null ||
  row.createdAt === null ||
  row.updatedAt === null
    ? undefined
    : {
        id: row.conversationId,
        companyId: row.companyId,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };

export const readOwnedConversation = async (
  db: Database,
  request: { readonly sessionId: string; readonly conversationId: string; readonly now: Date },
): Promise<ConversationRead> => {
  const [row] = await db
    .select({
      conversationId: conversationTable.id,
      companyId: conversationTable.companyId,
      createdAt: conversationTable.createdAt,
      updatedAt: conversationTable.updatedAt,
    })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .innerJoin(
      userAccessTable,
      and(
        eq(userAccessTable.userId, session.userId),
        eq(userAccessTable.status, "approved"),
        isNotNull(userAccessTable.companyId),
      ),
    )
    .leftJoin(
      conversationTable,
      and(
        eq(conversationTable.id, request.conversationId),
        eq(conversationTable.companyId, userAccessTable.companyId),
        eq(conversationTable.ownerUserId, session.userId),
      ),
    )
    .where(and(eq(session.id, request.sessionId), gt(session.expiresAt, request.now)))
    .limit(1);

  if (row === undefined) return { outcome: "unauthorized" };

  const header = headerOf(row);

  return header === undefined ? { outcome: "notFound" } : { outcome: "found", header };
};
