import handler from "@tanstack/react-start/server-entry";
import { wrapWorkerFetch } from "./shared/api/securityHeaders.js";

export function createWorker(
  serverHandler: { fetch(request: Request): Promise<Response> | Response } = handler,
) {
  return {
    fetch(request: Request) {
      return wrapWorkerFetch(serverHandler, request);
    },
  };
}

export default createWorker();
