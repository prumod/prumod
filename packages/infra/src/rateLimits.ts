import type { CloudStage } from "./deployment";

/** The caps a request limit may use, in requests per minute. Each has its own Worker binding. */
export const rateLimitCaps = [10, 20, 60] as const;

type RateLimitCap = (typeof rateLimitCaps)[number];

// Bindings with the same namespace id share their counters across every Worker of the Cloudflare
// account, so each stage has its own range. Local Workers run alone and share one.
const firstNamespaceIds = {
  local: 452_000,
  testing: 452_100,
  demo: 452_200,
  production: 452_300,
} as const satisfies Record<CloudStage | "local", number>;

export type RateLimitStage = keyof typeof firstNamespaceIds;

/** The settings of the stage's binding for the cap. Cloudflare counts per location, approximately. */
export function rateLimitSettings(stage: RateLimitStage, cap: RateLimitCap) {
  return {
    namespaceId: firstNamespaceIds[stage] + cap,
    simple: { limit: cap, period: 60 as const },
  };
}

/** The stage whose counters the deployment uses. `deploymentConfig` has already checked the name. */
export function rateLimitStageOf(stage: string): RateLimitStage {
  return stage === "testing" || stage === "demo" || stage === "production" ? stage : "local";
}
