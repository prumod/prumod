import { untilAborted } from "@prumod/shared/deadline";
import { HttpStatus } from "./httpStatus.js";

// Cloudflare does not say when the caller may try again, so a refusal names the whole window.
const WINDOW_SECONDS = 60;

/** The binding takes no signal. A count that takes longer fails the request, as a binding error does. */
const LIMITER_TIMEOUT_MS = 2_000;

export type RequestLimit = {
  /** What is being limited. Limits with different names never share a counter. */
  readonly name: string;
  /** Requests per minute. Each cap is a Worker binding (packages/infra/src/rateLimitBindings.ts). */
  readonly max: 10 | 20 | 60;
  /** Who is being limited: the client's IP address unless given. */
  readonly identity?: string;
};

export type RateLimiters = Pick<Env, `RATE_LIMIT_${RequestLimit["max"]}`>;

/** Cloudflare sets the only trusted client address. Requests without it share one counter. */
function clientIpOf(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "unknown";
}

/**
 * Counts the request against each limit, in order, and throws a 429 response at the first one that
 * is exceeded. Cloudflare counts per location and approximately, so a few requests over the cap can
 * pass: this slows abuse down and is not an exact quota.
 */
export async function enforceRateLimit(
  limiters: RateLimiters,
  request: Request,
  limits: readonly RequestLimit[],
): Promise<void> {
  for (const { name, max, identity = clientIpOf(request) } of limits) {
    const { success } = await untilAborted(
      limiters[`RATE_LIMIT_${max}`].limit({ key: `${name}:${identity}` }),
      AbortSignal.timeout(LIMITER_TIMEOUT_MS),
    );

    if (!success) {
      throw Response.json(
        { error: "Too many requests. Try again later." },
        {
          status: HttpStatus.TooManyRequests,
          headers: { "Cache-Control": "no-store", "Retry-After": String(WINDOW_SECONDS) },
        },
      );
    }
  }
}
