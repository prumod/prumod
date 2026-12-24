export const PROVIDER_IDS = ["openrouter", "typesafe", "cloudflare"] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];

export type SemanticStatus = "pass" | "violation" | "uncertain";

export interface SemanticEvaluation {
  readonly model: string;
  readonly instruction: string;
  readonly content: string;
  readonly signal?: AbortSignal;
}

export interface SemanticVerdict {
  readonly status: SemanticStatus;
  readonly confidence?: number;
  readonly provider: ProviderId;
  readonly model: string;
}

export interface SemanticProvider {
  evaluate(input: SemanticEvaluation): Promise<SemanticVerdict>;
}
