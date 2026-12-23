import { sql } from "drizzle-orm";
import { getRuntime } from "./runtime.server.js";
import { ENV } from "./env.server.js";
import { DependencyUnavailable, handleRequest } from "./shared/observability/observability.js";
import { publicAnalyticsConfig } from "./shared/observability/analyticsConfig.js";
import { createCompanyRepository } from "./compositionRoot.server.js";

function json<Body>(value: Body, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export function protect(operation: string, request: Request, action: () => Promise<Response>) {
  return handleRequest(operation, ENV.GIT_SHA ?? "local", request, action);
}

export function getHealth(request: Request) {
  return protect("health", request, async () => {
    const runtime = getRuntime();

    let hasCompany: boolean;

    try {
      await runtime.db.execute(sql.raw("SELECT 1"));
      hasCompany = await createCompanyRepository(runtime.db).exists();
    } catch (error) {
      throw new DependencyUnavailable(error);
    }

    // The installation is not ready without its company: every request depends on it.
    if (!hasCompany) return json({ status: "notReady", reason: "company" }, 503);

    return json({ status: "ready", revision: runtime.config.revision });
  });
}

export function getAnalyticsConfig(request: Request) {
  return protect("get_analytics_config", request, async () =>
    json(publicAnalyticsConfig(ENV.DEPLOYMENT_STAGE, ENV.POSTHOG_PROJECT_TOKEN)),
  );
}
