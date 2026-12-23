import { createFileRoute } from "@tanstack/react-router";
import { getAnalyticsConfig } from "../../application.server.js";

export const Route = createFileRoute("/api/analytics-config")({
  server: { handlers: { GET: ({ request }) => getAnalyticsConfig(request) } },
});
