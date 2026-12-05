import { asc, eq, sql } from "drizzle-orm";
import { user } from "@prumod/db/schema/auth";
import type { Database } from "@prumod/db";
import { companyTable } from "../../../company/company.server.js";
import type { Access } from "../../../../../pages/access/access.js";
import type { AccessRepository, PersonAccess } from "./access.repository.js";
import { accessTable } from "../../infra/outgoing/drizzle/accessTable.js";
import { DrizzleAccessMapper } from "./DrizzleAccessMapper.server.js";

export class DrizzleAccessRepository implements AccessRepository {
  constructor(private readonly db: Database) {}

  async findAccess(userId: string) {
    const [row] = await this.db
      .select()
      .from(accessTable)
      .where(eq(accessTable.userId, userId))
      .limit(1);

    return row ? DrizzleAccessMapper.toDomain(row) : undefined;
  }

  async insertAccessIfAbsent(access: Access) {
    await this.db
      .insert(accessTable)
      .values(DrizzleAccessMapper.toRow(access))
      .onConflictDoNothing();
  }

  async hasAdministrator() {
    const rows = await this.db
      .select({ userId: accessTable.userId })
      .from(accessTable)
      .where(eq(accessTable.administrator, true))
      .limit(1);

    return rows.length > 0;
  }

  async save(access: Access) {
    await this.db
      .update(accessTable)
      .set(DrizzleAccessMapper.toRow(access))
      .where(eq(accessTable.userId, access.userId));
  }

  async listPeople(): Promise<PersonAccess[]> {
    const rows = await this.db
      .select({ userId: user.id, name: user.name, email: user.email, row: accessTable })
      .from(accessTable)
      .innerJoin(user, eq(user.id, accessTable.userId))
      .orderBy(sql`${accessTable.status} = 'pending' desc`, asc(user.name));

    return rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      access: DrizzleAccessMapper.toDomain(row.row),
    }));
  }

  async installationCompanyId() {
    const [company] = await this.db.select({ id: companyTable.id }).from(companyTable).limit(1);

    if (!company) throw new Error("The installation has no company.");

    return company.id;
  }
}
