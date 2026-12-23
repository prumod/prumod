import { describeError, type Log } from "@prumod/shared/log";
import type { BetterAuthOptions } from "better-auth";
import { isAPIError } from "better-auth/api";

/**
 * The fixed start of a Better Auth message. What follows a colon, a quote or a bracket is a value:
 * a URL the caller sent, or a failed query's SQL and parameters (session tokens, e-mails).
 */
function reasonOf(message: string): string | undefined {
  const start = message.split(/[:"`(\n]/, 1)[0]?.trim() ?? "";

  return /^[A-Za-z_][A-Za-z_ .,'-]{0,99}$/.test(start) ? start : undefined;
}

/**
 * Better Auth's logging as content-free `auth_failed` lines. By default it prints raw errors and
 * messages that quote their values. A line that carries an error is an error; the others are
 * refusals the caller can cause at will, such as an unknown origin, and are warnings.
 */
export function authLogging(log: Log) {
  return {
    logger: {
      log: (_level, message, ...details) => {
        // Some calls pass the error itself as the message, against the type: its text starts with its name.
        const reason = reasonOf(String(message));
        const error = [message, ...details].find((detail) => detail instanceof Error);

        if (error === undefined) log.warn("auth_failed", { reason });
        else log.error("auth_failed", { reason, ...describeError(error) });
      },
    },
    // Better Auth has already logged what an APIError of its own stands for.
    onError: (error) => {
      if (!isAPIError(error))
        log.error("auth_failed", { reason: "Unhandled", ...describeError(error) });
    },
  } satisfies {
    logger: BetterAuthOptions["logger"];
    onError: NonNullable<BetterAuthOptions["onAPIError"]>["onError"];
  };
}
