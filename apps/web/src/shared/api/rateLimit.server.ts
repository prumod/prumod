import { sql } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { HttpStatus } from "./httpStatus.js";

export const RATE_LIMIT_WINDOW_SECONDS = 60;

export type RateLimit = {
  readonly name: string;
  readonly max: number;
  readonly identity?: string;
};

type RateLimitCounter = { retryAfter: number };

type RateLimitOutcome = RateLimitCounter & { allowed: boolean };

/** Cloudflare supplies the only trusted client address header. Local requests share the safe fallback. */
export function clientIpOf(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "unknown";
}

/** The counter key never stores a raw address or user id in the database. */
export async function rateLimitKey(identity: string, name: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${name}\0${identity}`),
  );

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function consume(db: Database, key: string, max: number): Promise<RateLimitOutcome> {
  const { rows } = await db.execute<RateLimitCounter>(sql`
    INSERT INTO request_rate_limit (key, window_started_at, count)
    VALUES (${key}, CURRENT_TIMESTAMP, 1)
    ON CONFLICT (key) DO UPDATE SET
      window_started_at = CASE
        WHEN request_rate_limit.window_started_at <= CURRENT_TIMESTAMP - INTERVAL '1 minute'
          THEN EXCLUDED.window_started_at
        ELSE request_rate_limit.window_started_at
      END,
      count = CASE
        WHEN request_rate_limit.window_started_at <= CURRENT_TIMESTAMP - INTERVAL '1 minute'
          THEN 1
        ELSE request_rate_limit.count + 1
      END
    WHERE request_rate_limit.window_started_at <= CURRENT_TIMESTAMP - INTERVAL '1 minute'
      OR request_rate_limit.count < ${max}
    RETURNING
      GREATEST(
        1,
        CEIL(EXTRACT(EPOCH FROM (window_started_at + INTERVAL '1 minute' - CURRENT_TIMESTAMP)))
      )::int AS "retryAfter"
  `);

  if (rows[0]) return { ...rows[0], allowed: true };

  const current = await db.execute<RateLimitCounter>(sql`
    SELECT GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM (window_started_at + INTERVAL '1 minute' - CURRENT_TIMESTAMP)))
    )::int AS "retryAfter"
    FROM request_rate_limit
    WHERE key = ${key}
  `);

  const row = current.rows[0];

  if (!row) throw new Error("The rate-limit counter disappeared while it was being checked.");

  return { ...row, allowed: false };
}

/**
 * Consumes each identity bucket and returns a 429 response as soon as one cap is exceeded.
 * Buckets use a fixed one-minute window, and a denied request remains denied until that window ends.
 */
export async function enforceRateLimit(
  db: Database,
  request: Request,
  limits: readonly RateLimit[],
): Promise<void> {
  const ip = clientIpOf(request);

  for (const limit of limits) {
    const identity = limit.identity ?? ip;
    const counter = await consume(db, await rateLimitKey(identity, limit.name), limit.max);

    if (!counter.allowed) {
      throw Response.json(
        { error: "Too many requests. Try again later." },
        {
          status: HttpStatus.TooManyRequests,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(counter.retryAfter),
          },
        },
      );
    }
  }
}
