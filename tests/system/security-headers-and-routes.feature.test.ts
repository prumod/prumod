import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, expect } from "vitest";
import { feature } from "../../features/security/security-headers-and-routes.feature";
import { createTestApplication } from "../../apps/web/tests/support/testSupport.js";
import type { TestApplication } from "../../apps/web/tests/support/testSupport.js";

type RouteProbe = {
  readonly label: string;
  readonly method: string;
  readonly path: string;
  readonly body?: { readonly provider?: string; readonly name?: string };
  readonly expectedStatuses?: readonly number[];
};

type ObservedResponse = {
  readonly probe: RouteProbe;
  readonly status: number;
  readonly headers: Headers;
};

const EXPECTED_HSTS = "max-age=63072000; includeSubDomains; preload";

const EXPECTED_CSP_DIRECTIVES = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "https://eu-assets.i.posthog.com",
  "https://eu.i.posthog.com",
  "https://lh3.googleusercontent.com",
] as const;

function discoverBuiltAssetProbes(): RouteProbe[] {
  const assetsDir = fileURLToPath(new URL("../../apps/web/dist/client/assets", import.meta.url));
  const files = readdirSync(assetsDir).sort();
  const jsAsset = files.find((name) => name.endsWith(".js"));
  const cssAsset = files.find((name) => name.endsWith(".css"));

  if (!jsAsset || !cssAsset) {
    throw new Error(`Expected built JS and CSS assets in ${assetsDir}`);
  }

  return [
    { label: `GET /assets/${jsAsset}`, method: "GET", path: `/assets/${jsAsset}` },
    { label: `GET /assets/${cssAsset}`, method: "GET", path: `/assets/${cssAsset}` },
  ];
}

const REPRESENTATIVE_ROUTES: readonly RouteProbe[] = [
  { label: "GET /", method: "GET", path: "/" },
  { label: "GET /privacy", method: "GET", path: "/privacy" },
  { label: "GET /terms", method: "GET", path: "/terms" },
  { label: "GET /healthz", method: "GET", path: "/healthz" },
  { label: "GET /api/analytics-config", method: "GET", path: "/api/analytics-config" },
  { label: "GET /api/auth/get-session", method: "GET", path: "/api/auth/get-session" },
  { label: "GET /api/unknown (404)", method: "GET", path: "/api/unknown" },
  { label: "GET /nao-existe (404/SSR)", method: "GET", path: "/nao-existe" },
  { label: "GET /_serverFn/unknown (error/500)", method: "GET", path: "/_serverFn/unknown" },
  {
    label: "GET /api/auth/callback/google (redirect/error)",
    method: "GET",
    path: "/api/auth/callback/google",
  },
  {
    label: "POST /api/auth/update-user (refusal)",
    method: "POST",
    path: "/api/auth/update-user",
    body: { name: "Injected" },
  },
];

const PUBLIC_ROUTES: readonly RouteProbe[] = [
  {
    label: "POST /api/auth/sign-in/social",
    method: "POST",
    path: "/api/auth/sign-in/social",
    body: { provider: "google" },
    expectedStatuses: [200, 302],
  },
  {
    label: "GET /api/auth/callback/google",
    method: "GET",
    path: "/api/auth/callback/google",
    expectedStatuses: [200, 302, 400],
  },
  {
    label: "GET /api/auth/get-session",
    method: "GET",
    path: "/api/auth/get-session",
    expectedStatuses: [200],
  },
  {
    label: "POST /api/auth/sign-out",
    method: "POST",
    path: "/api/auth/sign-out",
    body: {},
    expectedStatuses: [200],
  },
  {
    label: "GET /api/analytics-config",
    method: "GET",
    path: "/api/analytics-config",
    expectedStatuses: [200],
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
    responses: await probeRoutes(app, [...REPRESENTATIVE_ROUTES, ...discoverBuiltAssetProbes()]),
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

        for (const directive of EXPECTED_CSP_DIRECTIVES) {
          expect(
            csp,
            `${probe.label} (HTTP ${status}) Content-Security-Policy must include ${directive}; got: ${String(csp)}`,
          ).toContain(directive);
        }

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
          `${probe.label} (HTTP ${status}) must set Strict-Transport-Security: ${EXPECTED_HSTS}`,
        ).toBe(EXPECTED_HSTS);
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
        const allowed = probe.expectedStatuses ?? [200];

        expect(
          allowed,
          `Expected public route ${probe.label} to return one of [${allowed.join(", ")}], got HTTP ${status}`,
        ).toContain(status);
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
