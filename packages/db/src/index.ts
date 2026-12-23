import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import type { DatabaseConfig } from "./config";
import { relations } from "./relations";

const originalFetchEndpoint = neonConfig.fetchEndpoint;

// Only the disposable local Neon proxy terminates HTTP on loopback.
// Delegate hosted routing (including authenticated requests) to the driver.
neonConfig.fetchEndpoint = (host, port, options) => {
  if (host === "db.localtest.me") return `http://127.0.0.1:${port}/sql`;

  return originalFetchEndpoint instanceof Function
    ? originalFetchEndpoint(host, port, options)
    : originalFetchEndpoint;
};

/** Below the 10 s the Worker waits for the assistant origin, so the origin answers before it. */
const DEFAULT_QUERY_TIMEOUT_MS = 8_000;

/**
 * The Neon HTTP database. A query or batch that has no full answer after `queryTimeoutMs` fails.
 * It is never sent again: the database may have committed a write whose answer was lost.
 */
export function createDb(
  env: DatabaseConfig,
  { queryTimeoutMs = DEFAULT_QUERY_TIMEOUT_MS }: { readonly queryTimeoutMs?: number } = {},
) {
  const sql = neon(env.DATABASE_URL, {
    fetchOptions: {
      // A getter: the driver reads the options for each request, so each one gets its own timeout.
      get signal() {
        return AbortSignal.timeout(queryTimeoutMs);
      },
    },
  });

  return drizzle({ client: sql, relations });
}

export type Database = ReturnType<typeof createDb>;
