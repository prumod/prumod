import { untilAborted } from "@prumod/shared/deadline";
import { HttpStatus } from "./httpStatus.js";

const WINDOW_SECONDS = 60;

const LIMITER_TIMEOUT_MS = 2_000;

export type RequestLimit = {
  readonly name: string;
  readonly max: 10 | 20 | 60;
  readonly identity?: string;
};

export type RateLimiters = Pick<Env, `RATE_LIMIT_${RequestLimit["max"]}`>;

function clientIpOf(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "unknown";
}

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
