import { APICallError } from "ai";
import type { AssistantUnavailableReason } from "./assistant.runtime.js";

const MONTHS_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** A real provider response, recorded once, that says the model stays unavailable for a while. */
type RecordedUnavailableResponse = {
  readonly reason: Exclude<AssistantUnavailableReason, "error">;
  /** Who recorded it, where and when, so a later reader can record it again. */
  readonly recordedFrom: string;
  readonly statusCode: number;
  /** Text of the recorded body that no other refusal of that status holds. */
  readonly bodyIncludes: string;
};

/**
 * The responses the runtime recognises (design «Model input», Configuration). Any other provider
 * error is «não está disponível agora».
 *
 * RECORD (#268 production checkpoint, decisions.md #268-2): neither Anthropic's workspace spend
 * limit nor Workers AI's daily neuron limit documents its body (spike 268-8, 268-9). Add each one
 * here from a real response, never from documentation or memory, with the same body in
 * apps/web/tests/support/controlledModelResponses.ts.
 */
const RECORDED_UNAVAILABLE_RESPONSES: readonly RecordedUnavailableResponse[] = [];

/**
 * Workers AI's daily free allocation (design «Assistant loop», Unavailable). The code is the
 * design's; no recorded response confirms it yet (spike 268-9).
 */
function isWorkersAiDailyLimit(text: string) {
  return text.includes("3036") || (text.includes("daily") && text.includes("neuron"));
}

function isTransient(statusCode: number | undefined, text: string) {
  return (
    statusCode === 429 ||
    statusCode === 529 ||
    (statusCode !== undefined && statusCode >= 500) ||
    text.includes("3040") ||
    text.includes("timeout") ||
    text.includes("overloaded") ||
    text.includes("econnrefused") ||
    text.includes("fetch failed")
  );
}

export type ClassifiedProviderError = {
  readonly retryable: boolean;
  readonly reason: AssistantUnavailableReason;
};

/** Why a failed model call failed, and whether one more attempt may help. */
export function classifyProviderError(error: Error): ClassifiedProviderError {
  const statusCode = APICallError.isInstance(error) ? error.statusCode : undefined;
  const body = APICallError.isInstance(error) ? (error.responseBody ?? "") : "";

  const recorded = RECORDED_UNAVAILABLE_RESPONSES.find(
    (response) => response.statusCode === statusCode && body.includes(response.bodyIncludes),
  );

  if (recorded !== undefined) return { retryable: false, reason: recorded.reason };

  const text = `${error.message} ${body}`.toLowerCase();

  if (isWorkersAiDailyLimit(text)) return { retryable: false, reason: "dailyLimit" };

  return { retryable: isTransient(statusCode, text), reason: "error" };
}

/** What the person reads for each reason (PRD story 48). The spend limit lifts on the 1st. */
export function unavailableReply(reason: AssistantUnavailableReason, now: Date): string {
  switch (reason) {
    case "dailyLimit":
      return "O assistente não está disponível até amanhã. O resto da página continua a funcionar.";

    case "spendLimit":
      return `O assistente não está disponível até 1 de ${MONTHS_PT[(now.getUTCMonth() + 1) % 12]}. O resto da página continua a funcionar.`;

    case "error":
      return "O assistente não está disponível agora.";
  }
}
