import { createFileRoute } from "@tanstack/react-router";
import { getHealth } from "../application.server.js";

export const Route = createFileRoute("/healthz")({
  server: { handlers: { GET: ({ request }) => getHealth(request) } },
});
