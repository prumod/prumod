// Public production files sit at each module root; all subfolders are private.
const roots = [
  "apps/collector/src/modules",
  "apps/web/src/pages",
  "apps/web/src/shared",
  "apps/web/src/server/modules",
  "apps/web/src/server/shared",
  "packages/shared/src",
];

const modulePath = `^(?:${roots.join("|")})/[^/]+/`;
const internals = `^(?:${roots.join("|")})/[^/]+/[^/]+/`;
const tests = "(?:\\.(?:spec|test)\\.[cm]?[jt]sx?$|(?:^|/)(?:tests|testSupport|fixtures)/)";

// Only compiled RPC entries may bridge client code to server-only implementations.
const serverRoutes = "^apps/web/src/routes/(?:api/|healthz\\.ts$)";
const featureServer = "^apps/web/src/pages/[^/]+/.*\\.server\\.[jt]sx?$";
const featureFunctions = "^apps/web/src/pages/[^/]+/useCases/[^/]+/[^/]+\\.functions\\.[jt]s$";

const serverSource =
  "^(?:apps/web/src/(?:server/|env\\.server|services)|apps/web/src/pages/[^/]+/.*\\.server\\.[jt]sx?$)";

const serverTarget =
  "^(?:apps/web/src/(?:server/|env\\.server|services)|.*\\.server\\.[jt]sx?$|packages/(?:db|infra)/|@prumod/(?:db|infra)(?:/|$)|cloudflare:)";

const pureUseCase = "^apps/web/src/pages/([^/]+)/useCases/([^/]+)/[^/]+\\.ts$";
const pureUseCaseHelper = "^apps/web/src/pages/([^/]+)/useCases/[^/]+\\.ts$";
const pureDomain = "^apps/web/src/pages/([^/]+)/domain/[^/]+\\.ts$";
const featureDomainRoot = "^apps/web/src/pages/(?<feat>[a-z][A-Za-z0-9]*)/\\k<feat>\\.ts$";
const sharedActionsRoot = "^apps/web/src/shared/actions/actions\\.ts$";

const serverModuleDomainRoot =
  "^apps/web/src/server/modules/(?<mod>[a-z][A-Za-z0-9]*)/\\k<mod>\\.ts$";

const serverModuleDomain = "^apps/web/src/server/modules/([a-z][A-Za-z0-9]*)/domain/[^/]+\\.ts$";

// A server module's repos/<name>/ folder: the repository interface, its in-memory adapter and,
// ending in .server.ts, its Drizzle adapter and mapper.
const serverModuleRepo = "^apps/web/src/server/modules/([a-z][A-Za-z0-9]*)/repos/[^/]+/[^/]+\\.ts$";

const serverModulePureDomainTarget =
  "^apps/web/src/server/modules/$1/(?:domain|repos/[^/]+)/(?!.*\\.(?:server|functions)\\.ts$)[^/]+\\.ts$";

// The collector's use cases and domain stay free of infra: only the composition file and main.ts
// pick the database and the Diário da República adapters.
const collectorUseCase = "^apps/collector/src/modules/([^/]+)/useCases/([^/]+)/[^/]+\\.ts$";
const collectorDomain = "^apps/collector/src/modules/([^/]+)/domain/[^/]+\\.ts$";

// An abstraction sits next to its adapters, in repos/<name>/ or infra/outgoing/<name>/. Its file
// name starts in lower case and names its pattern: concurso.repository.ts, anuncio.source.ts.
const collectorAbstraction =
  "^apps/collector/src/modules/([^/]+)/(?:repos|infra/outgoing)/[^/]+/[a-z][A-Za-z0-9]*\\.(?:repository|source)\\.ts$";

const collectorAbstractionTarget =
  "^apps/collector/src/modules/$1/(?:repos|infra/outgoing)/[^/]+/[a-z][A-Za-z0-9]*\\.(?:repository|source)\\.ts$";

module.exports = {
  forbidden: [
    {
      name: "entrypoint-boundary-from-app",
      severity: "error",
      from: { pathNot: modulePath },
      to: { path: internals },
    },
    ...roots.flatMap((root) => [
      {
        name: `entrypoint-boundary-${root.replaceAll("/", "-")}`,
        severity: "error",
        from: { path: `^${root}/([^/]+)/` },
        to: { path: internals, pathNot: `^${root}/$1/` },
      },
      {
        name: `tests-private-${root.replaceAll("/", "-")}`,
        severity: "error",
        from: { path: `^${root}/([^/]+)/` },
        to: { path: `^(?:${roots.join("|")})/[^/]+/.*${tests}`, pathNot: `^${root}/$1/` },
      },
    ]),
    {
      name: "app-cannot-import-module-tests",
      severity: "error",
      from: { pathNot: modulePath },
      to: { path: `^(?:${roots.join("|")})/[^/]+/.*${tests}` },
    },
    {
      name: "production-cannot-import-tests",
      severity: "error",
      from: { pathNot: tests },
      to: { path: tests },
    },
    {
      name: "client-cannot-import-server",
      severity: "error",
      from: {
        path: "^(?:apps/web/src/|packages/ui/)",
        pathNot: [
          serverSource,
          featureFunctions,
          serverRoutes,
          "^apps/web/src/routeTree\\.gen\\.ts$",
          tests,
        ],
      },
      to: {
        path: [
          serverTarget,
          serverRoutes,
          "^(?:node:|.*node_modules/(?:drizzle-orm/|@neondatabase/|@tanstack/(?:start-server-core/|react-start/.*server)))",
        ],
        // A server module's framework-free root file (server/modules/<m>/<m>.ts) carries only
        // domain entities, value objects and repository interfaces; never .server.ts or infra.
        pathNot: [serverModuleDomainRoot],
      },
    },
    {
      name: "feature-usecase-is-independent",
      severity: "error",
      from: { path: pureUseCase, pathNot: ["\\.(?:server|functions)\\.ts$", tests] },
      to: {
        pathNot: [
          "^apps/web/src/pages/$1/useCases/$2/[^/]+\\.ts$",
          "^apps/web/src/pages/$1/useCases/[^/]+\\.ts$",
          "^apps/web/src/pages/$1/domain/[^/]+\\.ts$",
          featureDomainRoot,
          "^packages/shared/src/",
          sharedActionsRoot,
          serverModuleDomainRoot,
          "^(?:zod(?:/|$)|.*node_modules/zod/)",
        ],
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "feature-usecase-type-only-boundary",
      severity: "error",
      from: { path: pureUseCase, pathNot: ["\\.(?:server|functions)\\.ts$", tests] },
      to: {
        pathNot: [
          "^apps/web/src/pages/$1/useCases/[^/]+/[^/]+\\.ts$",
          "^apps/web/src/pages/$1/useCases/[^/]+\\.ts$",
          "^apps/web/src/pages/$1/domain/[^/]+\\.ts$",
          featureDomainRoot,
          "^packages/shared/src/",
          sharedActionsRoot,
          serverModuleDomainRoot,
          "^(?:zod(?:/|$)|.*node_modules/zod/)",
        ],
      },
    },
    {
      name: "feature-usecase-helper-is-independent",
      severity: "error",
      from: { path: pureUseCaseHelper, pathNot: ["\\.(?:server|functions)\\.ts$", tests] },
      to: {
        pathNot: [
          "^apps/web/src/pages/$1/useCases/[^/]+\\.ts$",
          "^apps/web/src/pages/$1/domain/[^/]+\\.ts$",
          featureDomainRoot,
          "^packages/shared/src/",
          sharedActionsRoot,
          serverModuleDomainRoot,
          "^(?:zod(?:/|$)|.*node_modules/zod/)",
        ],
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "feature-usecase-helper-type-only-boundary",
      severity: "error",
      from: { path: pureUseCaseHelper, pathNot: ["\\.(?:server|functions)\\.ts$", tests] },
      to: {
        pathNot: [
          "^apps/web/src/pages/$1/useCases/[^/]+/[^/]+\\.ts$",
          "^apps/web/src/pages/$1/useCases/[^/]+\\.ts$",
          "^apps/web/src/pages/$1/domain/[^/]+\\.ts$",
          featureDomainRoot,
          "^packages/shared/src/",
          sharedActionsRoot,
          serverModuleDomainRoot,
          "^(?:zod(?:/|$)|.*node_modules/zod/)",
        ],
      },
    },
    {
      name: "feature-domain-is-independent",
      severity: "error",
      from: { path: pureDomain, pathNot: ["\\.(?:server|functions)\\.ts$", tests] },
      to: { pathNot: ["^apps/web/src/pages/$1/domain/[^/]+\\.ts$", "^packages/shared/src/"] },
    },
    {
      name: "feature-usecase-cannot-import-adapters",
      severity: "error",
      from: {
        path: [pureUseCase, pureUseCaseHelper],
        pathNot: ["\\.(?:server|functions)\\.ts$", tests],
      },
      to: { path: "\\.(?:server|functions)\\.ts$" },
    },
    {
      name: "server-module-domain-root-is-independent",
      severity: "error",
      from: { path: serverModuleDomainRoot },
      to: {
        pathNot: [
          serverModulePureDomainTarget,
          "^packages/shared/src/",
          sharedActionsRoot,
          "^(?:zod(?:/|$)|.*node_modules/zod/)",
        ],
      },
    },
    {
      name: "server-module-domain-is-independent",
      severity: "error",
      from: { path: serverModuleDomain, pathNot: ["\\.(?:server|functions)\\.ts$", tests] },
      to: {
        pathNot: [
          serverModulePureDomainTarget,
          "^packages/shared/src/",
          sharedActionsRoot,
          "^(?:zod(?:/|$)|.*node_modules/zod/)",
        ],
      },
    },
    {
      name: "server-module-repo-is-independent",
      severity: "error",
      from: { path: serverModuleRepo, pathNot: ["\\.(?:server|functions)\\.ts$", tests] },
      to: {
        pathNot: [
          serverModulePureDomainTarget,
          "^packages/shared/src/",
          "^(?:zod(?:/|$)|.*node_modules/zod/)",
        ],
      },
    },
    {
      name: "shared-actions-is-independent",
      severity: "error",
      from: { path: sharedActionsRoot },
      to: {
        pathNot: ["^packages/shared/src/", "^(?:zod(?:/|$)|.*node_modules/zod/)"],
      },
    },
    {
      name: "collector-usecase-is-independent",
      severity: "error",
      from: { path: collectorUseCase, pathNot: tests },
      to: {
        pathNot: [
          "^apps/collector/src/modules/$1/useCases/$2/[^/]+\\.ts$",
          "^apps/collector/src/modules/$1/domain/[^/]+\\.ts$",
          collectorAbstractionTarget,
          "^packages/shared/src/",
        ],
      },
    },
    {
      name: "collector-abstraction-is-independent",
      severity: "error",
      from: { path: collectorAbstraction, pathNot: tests },
      to: {
        pathNot: [
          "^apps/collector/src/modules/$1/domain/[^/]+\\.ts$",
          collectorAbstractionTarget,
          "^packages/shared/src/",
        ],
      },
    },
    {
      name: "collector-domain-is-independent",
      severity: "error",
      from: { path: collectorDomain, pathNot: tests },
      to: {
        pathNot: ["^apps/collector/src/modules/$1/domain/[^/]+\\.ts$", "^packages/shared/src/"],
      },
    },
    {
      name: "collector-and-web-are-independent",
      severity: "error",
      from: { path: "^apps/(collector|web)/" },
      to: { path: "^apps/(?:collector|web)/", pathNot: "^apps/$1/" },
    },
    {
      name: "rpc-cannot-import-client",
      severity: "error",
      from: { path: featureFunctions },
      to: {
        path: "^apps/web/src/(?:shared/|pages/)",
        pathNot: ["^apps/web/src/pages/[^/]+/(?:useCases|domain|infra)/", sharedActionsRoot],
      },
    },
    {
      // A server module owns its domain; it never imports a page feature, not even its root file.
      name: "server-module-cannot-import-pages",
      severity: "error",
      from: { path: "^apps/web/src/server/modules/" },
      to: { path: "^apps/web/src/pages/" },
    },
    {
      name: "server-cannot-import-client",
      severity: "error",
      from: { path: serverSource },
      to: {
        path: "^apps/web/src/(?:pages|shared)/",
        pathNot: [
          featureServer,
          featureFunctions,
          "^apps/web/src/pages/[^/]+/(?:useCases/[^/]+|useCases|domain)/[^/]+\\.ts$",
          // A feature root file (pages/<feature>/<feature>.ts) is its public entry; other files at
          // the feature's top level are not.
          "^apps/web/src/pages/([^/]+)/\\1\\.ts$",
          sharedActionsRoot,
        ],
      },
    },
    {
      name: "cross-application-shared-is-independent",
      severity: "error",
      from: { path: "^packages/shared/" },
      to: {
        path: "^(?:apps/(?:web|collector)/|packages/(?:db|infra|ui)/|@prumod/|@tanstack/|react(?:/|$)|drizzle-orm|cloudflare:|node:|zod(?:/|$)|.*node_modules/(?:@tanstack/|react(?:/|$)|react-dom/|drizzle-orm/|@neondatabase/|zod/))",
      },
    },
    {
      name: "frontend-shared-cannot-import-pages",
      severity: "error",
      from: { path: "^apps/web/src/shared/" },
      to: { path: "^apps/web/src/pages/" },
    },
    {
      name: "server-shared-cannot-import-domain-modules",
      severity: "error",
      from: { path: "^apps/web/src/server/shared/" },
      to: { path: "^apps/web/src/server/modules/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      // TanStack Router's generated route tree imports the router back as a type.
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
    {
      name: "no-unresolved-imports",
      severity: "error",
      from: {},
      to: { couldNotResolve: true, pathNot: "^cloudflare:workers$" },
    },
  ],
  options: {
    // TypeScript 7 has no JavaScript API, so parse TypeScript with swc.
    parser: "swc",
    doNotFollow: { path: "node_modules" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "node", "default"],
      extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"],
    },
  },
};
