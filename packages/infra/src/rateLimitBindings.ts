import * as Cloudflare from "alchemy/Cloudflare";
import { rateLimitSettings, type RateLimitStage } from "./rateLimits";

export const rateLimitBindings = (stage: RateLimitStage) => ({
  RATE_LIMIT_10: Cloudflare.RateLimit("RATE_LIMIT_10", rateLimitSettings(stage, 10)),
  RATE_LIMIT_20: Cloudflare.RateLimit("RATE_LIMIT_20", rateLimitSettings(stage, 20)),
  RATE_LIMIT_60: Cloudflare.RateLimit("RATE_LIMIT_60", rateLimitSettings(stage, 60)),
});
