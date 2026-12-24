import { describeError, Log } from "@prumod/shared/log";
import { z } from "zod";

const REQUEST_FAILED_MESSAGE = "Request failed. Try again.";

export class RequestFailed extends Error {
  readonly status = 500;

  constructor() {
    super(REQUEST_FAILED_MESSAGE);
  }
}

const httpRefusal = z.object({ statusCode: z.int().min(400).max(499) });

export function isHttpRefusal(cause: unknown): boolean {
  return httpRefusal.safeParse(cause).success;
}

const inputIssues = z.array(z.object({ message: z.string(), path: z.array(z.any()) })).min(1);

export function isInputRefusal(cause: unknown): boolean {
  if (!(cause instanceof Error)) return false;

  try {
    return inputIssues.safeParse(JSON.parse(cause.message)).success;
  } catch {
    return false;
  }
}

export class DependencyUnavailable extends Error {
  constructor(cause: unknown) {
    super("Dependency unavailable", { cause });
  }
}

function safeFrames(cause: unknown) {
  if (!(cause instanceof Error) || !cause.stack) return [];

  return cause.stack
    .split("\n")
    .map((line) => {
      const match = line.match(
        /^\s*at (?:async )?(?:(?<function>[\w.$]+) )?\(?(?<location>[^()\s?#]+):(?<line>\d+):(?<column>\d+)\)?$/,
      );

      if (!match?.groups) return undefined;
      const filename = match.groups.location?.split(/[\\/]/).at(-1);

      if (!filename || !/^[\w.-]+\.(?:[cm]?js|ts)$/.test(filename)) return undefined;

      return `${match.groups.function ? `${match.groups.function} ` : ""}${filename}:${match.groups.line}:${match.groups.column}`;
    })
    .filter((frame): frame is string => frame !== undefined)
    .slice(0, 5);
}

export function failureFields(cause: unknown) {
  return { ...describeError(cause), stack: safeFrames(cause) };
}

const requestIds = new WeakMap<Request, string>();

export function requestIdOf(request: Request): string {
  const known = requestIds.get(request);

  if (known !== undefined) return known;

  const requestId = crypto.randomUUID();

  requestIds.set(request, requestId);

  return requestId;
}

export function requestLog(request: Request | undefined): Log {
  return new Log(request === undefined ? {} : { requestId: requestIdOf(request) });
}

export async function handleRequest(
  operation: string,
  revision: string,
  request: Request,
  action: () => Promise<Response>,
) {
  const started = performance.now();
  let response: Response;

  try {
    response = await action();
  } catch (error) {
    if (error instanceof Response) {
      response = error;
    } else if (error instanceof SyntaxError) {
      response = Response.json({ error: "Invalid JSON." }, { status: 400 });
    } else {
      requestLog(request).error("request_failed", {
        operation,
        revision,
        durationMs: Math.round(performance.now() - started),
        ...failureFields(error instanceof DependencyUnavailable ? error.cause : error),
      });

      response =
        error instanceof DependencyUnavailable
          ? Response.json({ status: "unavailable" }, { status: 503 })
          : Response.json({ error: REQUEST_FAILED_MESSAGE }, { status: 500 });
    }
  }

  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Request-ID", requestIdOf(request));

  return response;
}
