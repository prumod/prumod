import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import type { DatabaseConfig } from "./config";
import { relations } from "./relations";

const originalFetchEndpoint = neonConfig.fetchEndpoint;

neonConfig.fetchEndpoint = (host, port, options) => {
  if (host === "db.localtest.me") return `http://127.0.0.1:${port}/sql`;

  return originalFetchEndpoint instanceof Function
    ? originalFetchEndpoint(host, port, options)
    : originalFetchEndpoint;
};

const DEFAULT_QUERY_TIMEOUT_MS = 8_000;

export function createDb(
  env: DatabaseConfig,
  { queryTimeoutMs = DEFAULT_QUERY_TIMEOUT_MS }: { readonly queryTimeoutMs?: number } = {},
) {
  const sql = neon(env.DATABASE_URL, {
    fetchOptions: {
      get signal() {
        return AbortSignal.timeout(queryTimeoutMs);
      },
    },
  });

  return drizzle({ client: sql, relations });
}

export type Database = ReturnType<typeof createDb>;
