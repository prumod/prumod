import handler from "@tanstack/react-start/server-entry";
import { wrapWorkerFetch } from "./shared/api/securityHeaders.js";

export default {
  fetch(request: Request) {
    return wrapWorkerFetch(handler, request);
  },
};
