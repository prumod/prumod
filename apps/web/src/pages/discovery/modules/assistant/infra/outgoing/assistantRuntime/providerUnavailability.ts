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

type RecordedUnavailableResponse = {
  readonly reason: Exclude<AssistantUnavailableReason, "error">;
  readonly recordedFrom: string;
  readonly statusCode: number;
  readonly bodyIncludes: string;
};

const RECORDED_UNAVAILABLE_RESPONSES: readonly RecordedUnavailableResponse[] = [];

const WORKERS_AI_DAILY_LIMIT_CODE = 3036;

const WorkersAiErrorData = z.object({ workersAIErrorCode: z.number() });

function isWorkersAiDailyLimit(error: APICallError) {
  const data = WorkersAiErrorData.safeParse(error.data);

  return (
    error.statusCode === 429 &&
    data.success &&
    data.data.workersAIErrorCode === WORKERS_AI_DAILY_LIMIT_CODE
  );
}

function isTransient(error: APICallError) {
  const { statusCode } = error;

  if (statusCode === undefined) return error.isRetryable;

  return statusCode === 429 || statusCode >= 500;
}

export type ClassifiedProviderError = {
  readonly retryable: boolean;
  readonly reason: AssistantUnavailableReason;
};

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
