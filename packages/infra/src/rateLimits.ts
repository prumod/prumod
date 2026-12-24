import type { CloudStage } from "./deployment";

export const rateLimitCaps = [10, 20, 60] as const;

type RateLimitCap = (typeof rateLimitCaps)[number];

const firstNamespaceIds = {
  local: 452_000,
  testing: 452_100,
  demo: 452_200,
  production: 452_300,
} as const satisfies Record<CloudStage | "local", number>;

export type RateLimitStage = keyof typeof firstNamespaceIds;

export function rateLimitSettings(stage: RateLimitStage, cap: RateLimitCap) {
  return {
    namespaceId: firstNamespaceIds[stage] + cap,
    simple: { limit: cap, period: 60 as const },
  };
}

export function rateLimitStageOf(stage: string): RateLimitStage {
  return stage === "testing" || stage === "demo" || stage === "production" ? stage : "local";
}
