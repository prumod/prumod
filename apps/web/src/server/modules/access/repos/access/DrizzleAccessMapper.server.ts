import { Access, type AccessStatus } from "../../../../../pages/access/access.js";
import type { accessTable } from "../../infra/outgoing/drizzle/accessTable.js";

/** Maps an access between the domain and its Drizzle row. */
export const DrizzleAccessMapper = {
  toDomain(row: typeof accessTable.$inferSelect) {
    if (!row.companyId) throw new Error("Access row has no company: " + row.userId);

    // SAFETY: the user_access_status_check constraint allows only the three access statuses.
    return new Access(row.userId, row.administrator, row.status as AccessStatus, row.companyId);
  },

  toRow(access: Access) {
    return {
      userId: access.userId,
      administrator: access.administrator,
      status: access.status,
      // Kept in step with `status` until release B drops the boolean (expand-then-contract).
      approved: access.approved,
      companyId: access.companyId,
    };
  },
};
