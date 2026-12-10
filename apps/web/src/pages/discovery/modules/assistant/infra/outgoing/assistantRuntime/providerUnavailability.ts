import { APICallError } from "ai";
import { z } from "zod";
import { ASSISTANT_UNAVAILABLE_NOW } from "../../../domain/assistantUnavailable.js";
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

/** Workers AI's internal code for its daily free allocation (design «Assistant loop», Unavailable). */
const WORKERS_AI_DAILY_LIMIT_CODE = 3036;

const WorkersAiErrorData = z.object({ workersAIErrorCode: z.number() });

/**
 * Workers AI's daily free allocation, read from the structured code `workers-ai-provider` attaches
 * (`data.workersAIErrorCode`, mapped by it to HTTP 429), never from the error's text.
 *
 * RECORD (#268 production checkpoint, decisions.md #268-2): no recorded response confirms the
 * code yet (spike 268-9). Once one is recorded, check its structured fields here.
 */
function isWorkersAiDailyLimit(error: APICallError) {
  const data = WorkersAiErrorData.safeParse(error.data);

  return (
    error.statusCode === 429 &&
    data.success &&
    data.data.workersAIErrorCode === WORKERS_AI_DAILY_LIMIT_CODE
  );
}

/** 429, 529 and 5xx get one retry; with no status, the AI SDK's own flag (a lost connection). */
function isTransient(error: APICallError) {
  const { statusCode } = error;

  if (statusCode === undefined) return error.isRetryable;

  return statusCode === 429 || statusCode >= 500;
}

export type ClassifiedProviderError = {
  readonly retryable: boolean;
  readonly reason: AssistantUnavailableReason;
};

/**
 * Why a failed model call failed, and whether one more attempt may help. Only a recorded response
 * or a structured field (the HTTP status, the provider's error code) decides; the error's text
 * never does, so any other failure is «não está disponível agora».
 */
export function classifyProviderError(error: Error): ClassifiedProviderError {
  if (!APICallError.isInstance(error)) return { retryable: false, reason: "error" };

  const body = error.responseBody ?? "";

  const recorded = RECORDED_UNAVAILABLE_RESPONSES.find(
    (response) => response.statusCode === error.statusCode && body.includes(response.bodyIncludes),
  );

  if (recorded !== undefined) return { retryable: false, reason: recorded.reason };

  if (isWorkersAiDailyLimit(error)) return { retryable: false, reason: "dailyLimit" };

  return { retryable: isTransient(error), reason: "error" };
}

/** What the person reads for each reason (PRD story 48). The spend limit lifts on the 1st. */
export function unavailableReply(reason: AssistantUnavailableReason, now: Date): string {
  switch (reason) {
    case "dailyLimit":
      return "O assistente não está disponível até amanhã. O resto da página continua a funcionar.";

    case "spendLimit":
      return `O assistente não está disponível até 1 de ${MONTHS_PT[(now.getUTCMonth() + 1) % 12]}. O resto da página continua a funcionar.`;

    case "error":
      return ASSISTANT_UNAVAILABLE_NOW;
  }
}
