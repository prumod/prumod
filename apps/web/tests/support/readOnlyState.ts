import { sql } from "drizzle-orm";
import type { TestApplication } from "./testSupport.js";

/** What a write would change: the company, the accesses, the categorias and the assistant's rows. */
export async function storedState(application: TestApplication) {
  const { rows } = await application.db.execute(sql`
    SELECT
      (SELECT json_agg(company ORDER BY company::text) FROM company) AS company,
      (SELECT json_agg(company_alvara ORDER BY company_alvara::text) FROM company_alvara) AS alvara,
      (SELECT json_agg(user_access ORDER BY user_access::text) FROM user_access) AS accesses,
      (SELECT count(*) FROM lote_categoria_manual) AS categorias,
      (SELECT count(*) FROM conversation) AS conversations,
      (SELECT count(*) FROM conversation_message) AS messages,
      (SELECT count(*) FROM assistant_usage) AS usage,
      (SELECT count(*) FROM assistant_preference) AS preferences,
      (SELECT count(*) FROM context_item) AS context`);

  return rows[0];
}
