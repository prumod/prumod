import { createFileRoute } from "@tanstack/react-router";
import { protect } from "../../../application.server.js";
import { ENV } from "../../../env.server.js";
import { getRuntime } from "../../../runtime.server.js";
import { enforceRateLimit } from "../../../shared/api/rateLimit.server.js";

// Only these method and path pairs reach better-auth. Every other path answers 404, and so do the
// Google ones on a read-only stage, which has no Google sign-in: a Google callback there never
// reaches better-auth, so it cannot consume a pending sign-in's state.
const allowedRoutes = [
  { method: "POST", path: "/api/auth/sign-in/social", google: true },
  { method: "GET", path: "/api/auth/callback/google", google: true },
  { method: "GET", path: "/api/auth/get-session", google: false },
  { method: "POST", path: "/api/auth/sign-out", google: false },
] as const;

function notFound() {
  return Response.json(
    { error: "Not found." },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}

async function handle(request: Request) {
  const runtime = await getRuntime();
  const path = new URL(request.url).pathname.replace(/\/$/, "");

  const allowed = allowedRoutes.some(
    (route) =>
      route.method === request.method &&
      route.path === path &&
      !(route.google && runtime.config.readOnly),
  );

  if (!allowed) return notFound();

  await enforceRateLimit(ENV, request, [
    { name: `auth:${path}`, max: path.endsWith("/sign-in/social") ? 10 : 60 },
  ]);

  return runtime.auth.handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => protect("auth", request, () => handle(request)),
      POST: ({ request }) => protect("auth", request, () => handle(request)),
      PUT: () => notFound(),
      PATCH: () => notFound(),
      DELETE: () => notFound(),
    },
  },
});
