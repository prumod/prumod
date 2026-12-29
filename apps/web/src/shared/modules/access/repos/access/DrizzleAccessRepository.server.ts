import { and, asc, eq, ne, sql } from "drizzle-orm";
import { user } from "@prumod/db/schema/auth";
import type { Database } from "@prumod/db";
import { companyAlvaraTable, companyTable, toCompany } from "../../../company/company.server.js";
import { Access, type AccessStatus } from "../../domain/Access.entity.js";
import type { PersonAccessReadModel } from "../../domain/personAccess.readModel.js";
import type { AccessWithCompanyReadModel } from "../../domain/accessWithCompany.readModel.js";
import type { AccessRepository } from "./access.repository.js";
import { accessTable } from "../../infra/outgoing/drizzle/accessTable.server.js";

function toAccess(row: typeof accessTable.$inferSelect) {
  if (!row.companyId) throw new Error("Access row has no company: " + row.userId);

  // SAFETY: the user_access_status_check constraint allows only the three access statuses.
  return new Access(row.userId, row.administrator, row.status as AccessStatus, row.companyId);
}

function toRow(access: Access) {
  return {
    userId: access.userId,
    administrator: access.administrator,
    status: access.status,
    approved: access.approved,
    companyId: access.companyId,
  };
}

const administratorLock = sql`select pg_advisory_xact_lock(hashtext('user_access.administrator'))`;

export class DrizzleAccessRepository implements AccessRepository {
  constructor(private readonly db: Database) {}

  async findAccess(userId: string) {
    const [row] = await this.db
      .select()
      .from(accessTable)
      .where(eq(accessTable.userId, userId))
      .limit(1);

    return row ? toAccess(row) : undefined;
  }

  async findAccessWithCompany(userId: string): Promise<AccessWithCompanyReadModel | undefined> {
    const rows = await this.db
      .select({ access: accessTable, company: companyTable, alvara: companyAlvaraTable })
      .from(accessTable)
      .leftJoin(companyTable, eq(companyTable.id, accessTable.companyId))
      .leftJoin(companyAlvaraTable, eq(companyAlvaraTable.companyId, companyTable.id))
      .where(eq(accessTable.userId, userId))
      .orderBy(asc(companyAlvaraTable.subcategoria));

    const [first] = rows;

    if (first === undefined) return undefined;

    return {
      access: toAccess(first.access),
      company: () =>
        first.company === null
          ? undefined
          : toCompany(
              first.company,
              rows.flatMap(({ alvara }) => (alvara === null ? [] : [alvara])),
            ),
    };
  }

  async insertAccessIfAbsent(access: Access) {
    await this.db.insert(accessTable).values(toRow(access)).onConflictDoNothing();
  }

  async hasAdministrator() {
    const rows = await this.db
      .select({ userId: accessTable.userId })
      .from(accessTable)
      .where(eq(accessTable.administrator, true))
      .limit(1);

    return rows.length > 0;
  }

  async grantGuestAccess(access: Access) {
    const upsert = this.db
      .insert(accessTable)
      .values(toRow(access))
      .onConflictDoUpdate({
        target: accessTable.userId,
        set: {
          administrator: access.administrator,
          status: access.status,
          approved: access.approved,
        },
      })
      .returning();

    const [row] = access.administrator
      ? (
          await this.db.batch([
            this.db.execute(administratorLock),
            this.db
              .update(accessTable)
              .set({ administrator: false })
              .where(
                and(eq(accessTable.administrator, true), ne(accessTable.userId, access.userId)),
              ),
            upsert,
          ])
        )[2]
      : await upsert;

    if (!row) throw new Error("The guest's access was not written for " + access.userId);

    return toAccess(row);
  }

  async transitionStatus(userId: string, expectedStatus: AccessStatus, nextStatus: AccessStatus) {
    const rows = await this.db
      .update(accessTable)
      .set({ status: nextStatus, approved: nextStatus === "approved" })
      .where(and(eq(accessTable.userId, userId), eq(accessTable.status, expectedStatus)))
      .returning({ userId: accessTable.userId });

    return rows.length === 1;
  }

  async listPeople(): Promise<PersonAccessReadModel[]> {
    const rows = await this.db
      .select({ userId: user.id, name: user.name, email: user.email, row: accessTable })
      .from(accessTable)
      .innerJoin(user, eq(user.id, accessTable.userId))
      .orderBy(sql`${accessTable.status} = 'pending' desc`, asc(user.name));

    return rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      access: toAccess(row.row),
    }));
  }

  async installationCompanyId() {
    const [company] = await this.db.select({ id: companyTable.id }).from(companyTable).limit(1);

    if (!company) throw new Error("The installation has no company.");

    return company.id;
  }
}
