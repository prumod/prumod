import handler from "@tanstack/react-start/server-entry";
import { applySecurityHeaders } from "./shared/api/securityHeaders.js";

export default {
  async fetch(request: Request) {
    const response = await handler.fetch(request);

    return applySecurityHeaders(response);
  },
};
