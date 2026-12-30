import { afterAll, expect } from "vitest";
import { feature } from "../../features/security/security-headers-and-routes.feature";
import { createTestApplication } from "../../apps/web/tests/support/testSupport.js";
import type { TestApplication } from "../../apps/web/tests/support/testSupport.js";

type RouteProbe = {
  readonly label: string;
  readonly method: string;
  readonly path: string;
  readonly body?: { readonly provider?: string; readonly name?: string };
};

type ObservedResponse = {
  readonly probe: RouteProbe;
  readonly status: number;
  readonly headers: Headers;
};

const REPRESENTATIVE_ROUTES: readonly RouteProbe[] = [
  { label: "GET /", method: "GET", path: "/" },
  { label: "GET /privacy", method: "GET", path: "/privacy" },
  { label: "GET /terms", method: "GET", path: "/terms" },
  { label: "GET /healthz", method: "GET", path: "/healthz" },
  { label: "GET /api/analytics-config", method: "GET", path: "/api/analytics-config" },
  { label: "GET /api/auth/get-session", method: "GET", path: "/api/auth/get-session" },
  { label: "GET /api/unknown", method: "GET", path: "/api/unknown" },
];

const PUBLIC_ROUTES: readonly RouteProbe[] = [
  {
    label: "POST /api/auth/sign-in/social",
    method: "POST",
    path: "/api/auth/sign-in/social",
    body: { provider: "google" },
  },
  {
    label: "GET /api/auth/callback/google",
    method: "GET",
    path: "/api/auth/callback/google",
  },
  {
    label: "GET /api/auth/get-session",
    method: "GET",
    path: "/api/auth/get-session",
  },
  {
    label: "POST /api/auth/sign-out",
    method: "POST",
    path: "/api/auth/sign-out",
    body: {},
  },
  {
    label: "GET /api/analytics-config",
    method: "GET",
    path: "/api/analytics-config",
  },
];

const DENIED_ROUTES: readonly RouteProbe[] = [
  {
    label: "POST /api/auth/update-user",
    method: "POST",
    path: "/api/auth/update-user",
    body: { name: "Injected" },
  },
  {
    label: "GET /api/auth/list-sessions",
    method: "GET",
    path: "/api/auth/list-sessions",
  },
  {
    label: "GET /api/unknown",
    method: "GET",
    path: "/api/unknown",
  },
  {
    label: "POST /api/unknown",
    method: "POST",
    path: "/api/unknown",
    body: {},
  },
];

async function probeRoutes(
  app: TestApplication,
  probes: readonly RouteProbe[],
): Promise<ObservedResponse[]> {
  const results: ObservedResponse[] = [];

  for (const probe of probes) {
    const response = await app.request(probe.path, "", probe.method, probe.body);

    results.push({
      probe,
      status: response.status,
      headers: response.headers,
    });
  }

  return results;
}

feature
  .scenario("Todas as respostas da aplicação enviam os cabeçalhos de segurança em vigor")
  .given("que a aplicação web está em execução")(async () => {
    application ??= await createTestApplication();

    return { application };
  })
  .when("se pedem as rotas representativas da aplicação")(async ({ application: app }) => ({
    responses: await probeRoutes(app, REPRESENTATIVE_ROUTES),
  }))
  .then("cada resposta inclui uma Content-Security-Policy em vigor com frame-ancestors")(
    ({ responses }) => {
      for (const { probe, status, headers } of responses) {
        const csp = headers.get("content-security-policy");
        const reportOnly = headers.get("content-security-policy-report-only");

        expect(
          csp,
          `${probe.label} (HTTP ${status}) is missing the enforced Content-Security-Policy header`,
        ).toBeTruthy();
        expect(
          csp,
          `${probe.label} (HTTP ${status}) Content-Security-Policy must include frame-ancestors 'none'; got: ${String(csp)}`,
        ).toContain("frame-ancestors 'none'");
        expect(
          reportOnly,
          `${probe.label} (HTTP ${status}) must enforce CSP, not set Content-Security-Policy-Report-Only`,
        ).toBeNull();
      }
    },
  )
  .and("cada resposta inclui Strict-Transport-Security, X-Content-Type-Options e Referrer-Policy")(
    ({ responses }) => {
      for (const { probe, status, headers } of responses) {
        const hsts = headers.get("strict-transport-security");
        const contentTypeOptions = headers.get("x-content-type-options");
        const referrerPolicy = headers.get("referrer-policy");

        expect(
          hsts,
          `${probe.label} (HTTP ${status}) is missing Strict-Transport-Security`,
        ).toMatch(/max-age=\d+/);
        expect(
          contentTypeOptions,
          `${probe.label} (HTTP ${status}) must set X-Content-Type-Options: nosniff`,
        ).toBe("nosniff");
        expect(referrerPolicy, `${probe.label} (HTTP ${status}) must set Referrer-Policy`).toBe(
          "strict-origin-when-cross-origin",
        );
      }
    },
  )
  .scenario("Apenas as quatro rotas de autenticação e a configuração de analítica são públicas")
  .given("que a aplicação web está em execução")(async () => {
    application ??= await createTestApplication();

    return { application };
  })
  .when("se verificam as rotas públicas permitidas")(async ({ application: app }) => ({
    application: app,
    publicResponses: await probeRoutes(app, PUBLIC_ROUTES),
  }))
  .then("as quatro rotas de autenticação e analytics-config respondem sem 404")(
    ({ publicResponses }) => {
      for (const { probe, status } of publicResponses) {
        expect(
          status,
          `Expected public route ${probe.label} to be reachable (not 404), got HTTP ${status}`,
        ).not.toBe(404);
      }
    },
  )
  .and("outras rotas de autenticação e caminhos /api/ desconhecidos respondem com 404")(
    async ({ application: app }) => {
      const deniedResponses = await probeRoutes(app, DENIED_ROUTES);

      for (const { probe, status } of deniedResponses) {
        expect(
          status,
          `Expected private/unknown route ${probe.label} to return 404, got HTTP ${status}`,
        ).toBe(404);
      }
    },
  )
  .run({ timeout: 240_000 });

let application: TestApplication | undefined;

afterAll(async () => {
  await application?.close();
}, 60_000);
