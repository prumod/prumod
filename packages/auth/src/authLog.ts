import { describeError, type Log } from "@prumod/shared/log";
import type { BetterAuthOptions } from "better-auth";
import { isAPIError } from "better-auth/api";

function reasonOf(message: string): string | undefined {
  const start = message.split(/[:"`(\n]/, 1)[0]?.trim() ?? "";

  return /^[A-Za-z_][A-Za-z_ .,'-]{0,99}$/.test(start) ? start : undefined;
}

export function authLogging(log: Log) {
  return {
    logger: {
      log: (_level, message, ...details) => {
        const reason = reasonOf(String(message));
        const error = [message, ...details].find((detail) => detail instanceof Error);

        if (error === undefined) log.warn("auth_failed", { reason });
        else log.error("auth_failed", { reason, ...describeError(error) });
      },
    },
    onError: (error) => {
      if (!isAPIError(error))
        log.error("auth_failed", { reason: "Unhandled", ...describeError(error) });
    },
  } satisfies {
    logger: BetterAuthOptions["logger"];
    onError: NonNullable<BetterAuthOptions["onAPIError"]>["onError"];
  };
}
