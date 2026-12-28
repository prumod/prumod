// Public production files sit at each module root; all subfolders are private. A web module lives
// in shared/modules/<m>/ when two or more pages use it, or in pages/<page>/modules/<m>/ when only
// that page does. The shared root excludes shared/modules, which is a root of its own.
const roots = [
  { name: "apps-collector-src-modules", path: "apps/collector/src/modules" },
  { name: "apps-web-src-pages", path: "apps/web/src/pages" },
  { name: "apps-web-src-page-modules", path: "apps/web/src/pages/[^/]+/modules" },
  { name: "apps-web-src-shared-modules", path: "apps/web/src/shared/modules" },
  { name: "apps-web-src-shared", path: "apps/web/src/shared(?!/modules/)" },
  { name: "packages-shared-src", path: "packages/shared/src" },
];

const rootPaths = roots.map((root) => root.path).join("|");
const modulePath = `^(?:${rootPaths})/[^/]+/`;
const internals = `^(?:${rootPaths})/[^/]+/[^/]+/`;
const tests = "(?:\\.(?:spec|test)\\.[cm]?[jt]sx?$|(?:^|/)(?:tests|testSupport|fixtures)/)";

const webModules = "apps/web/src/(?:shared/modules|pages/[^/]+/modules)";

// A module's root files are its public entry: <m>.ts (isomorphic) and <m>.server.ts (server-only).
const webModuleRoot = `^${webModules}/(?<mod>[a-z][A-Za-z0-9]*)/\\k<mod>(?:\\.server)?\\.ts$`;
const webModuleIsomorphicRoot = `^${webModules}/(?<mod>[a-z][A-Za-z0-9]*)/\\k<mod>\\.ts$`;

// Only compiled RPC entries may bridge client code to server-only implementations. They are public
// entry points of their module, like its root files.
const serverRoutes = "^apps/web/src/routes/(?:api/|healthz\\.ts$)";
const featureController = `^${webModules}/[^/]+/useCases/[^/]+/[^/]+\\.controller\\.[jt]s$`;

// src/start.ts is compiled the same way: the browser gets its middleware without the server bodies.
const startEntry = "^apps/web/src/start\\.ts$";

// A page's view models are the page's public contract for app code and tests: they hold the text
// the page draws, so tests of that text import them. Other pages and modules still cannot.
const pageViewModel = "^apps/web/src/pages/[^/]+/viewModels/[^/]+\\.viewModel\\.ts$";

// Server-only code is marked by its file name, not its folder: *.server.ts, plus the Worker entry.
const serverSource =
  "^(?:apps/web/src/(?:worker\\.ts$|env\\.server|services)|apps/web/src/.*\\.server\\.[jt]sx?$)";

const serverTarget =
  "^(?:apps/web/src/(?:worker\\.ts$|env\\.server|services)|.*\\.server\\.[jt]sx?$|packages/(?:db|infra)/|@prumod/(?:db|infra)(?:/|$)|cloudflare:)";

// A page's UI: everything in pages/<page>/ outside its modules/, and every .tsx file.
const clientUi = "^apps/web/src/(?:pages/[^/]+/(?!modules/)|.*\\.tsx$)";

const pureUseCase = `^(${webModules}/[^/]+)/useCases/([^/]+)/[^/]+\\.ts$`;
const pureUseCaseHelper = `^(${webModules}/[^/]+)/useCases/[^/]+\\.ts$`;
const pureDomain = `^(${webModules}/[^/]+)/domain/(?:exceptions/)?[^/]+\\.ts$`;
const pureRepo = `^(${webModules}/[^/]+)/repos/[^/]+/[^/]+\\.ts$`;
const sharedActionsRoot = "^apps/web/src/shared/actions/actions\\.ts$";
const zod = "^(?:zod(?:/|$)|.*node_modules/zod/)";
const notAdapter = "(?!.*\\.(?:server|controller)\\.ts$)";

// An abstraction sits next to its adapters, in repos/<name>/ or infra/outgoing/<name>/. Its file
// name starts in lower case and names its pattern: lote.repository.ts, assistant.runtime.ts.
const ownAbstraction =
  "^$1/(?:repos|infra/outgoing)/[^/]+/[a-z][A-Za-z0-9]*\\.(?:repository|runtime|source|client)\\.ts$";

// domain/exceptions/ holds only exceptions that several domain files share: <name>.exception.ts.
const ownDomain = `^$1/domain/(?:exceptions/${notAdapter}[^/]+\\.exception|${notAdapter}[^/]+)\\.ts$`;
const ownRepos = `^$1/repos/[^/]+/${notAdapter}[^/]+\\.ts$`;

// What a use case or its helpers may use besides its own folder.
const useCaseAllowed = [
  "^$1/useCases/[^/]+\\.ts$",
  ownDomain,
  ownAbstraction,
  webModuleIsomorphicRoot,
  "^packages/shared/src/",
  sharedActionsRoot,
  zod,
];

// The collector's use cases and domain stay free of infra: only the composition file and main.ts
// pick the database and the Diário da República adapters.
const collectorUseCase = "^apps/collector/src/modules/([^/]+)/useCases/([^/]+)/[^/]+\\.ts$";
const collectorDomain = "^apps/collector/src/modules/([^/]+)/domain/[^/]+\\.ts$";

// An abstraction sits next to its adapters, in repos/<name>/ or infra/outgoing/<name>/. Its file
// name starts in lower case and names its pattern: concurso.repository.ts, anuncio.source.ts, alert.client.ts.
const collectorAbstraction =
  "^apps/collector/src/modules/([^/]+)/(?:repos|infra/outgoing)/[^/]+/[a-z][A-Za-z0-9]*\\.(?:repository|source|client)\\.ts$";

const collectorAbstractionTarget =
  "^apps/collector/src/modules/$1/(?:repos|infra/outgoing)/[^/]+/[a-z][A-Za-z0-9]*\\.(?:repository|source|client)\\.ts$";

module.exports = {
  forbidden: [
    {
      name: "entrypoint-boundary-from-app",
      severity: "error",
      from: { pathNot: modulePath },
      to: { path: internals, pathNot: [featureController, webModuleRoot, pageViewModel] },
    },
    ...roots.flatMap((root) => [
      {
        name: `entrypoint-boundary-${root.name}`,
        severity: "error",
        from: { path: `^${root.path}/([^/]+)/` },
        to: { path: internals, pathNot: [`^${root.path}/$1/`, featureController] },
      },
      {
        name: `tests-private-${root.name}`,
        severity: "error",
        from: { path: `^${root.path}/([^/]+)/` },
        to: { path: `^(?:${rootPaths})/[^/]+/.*${tests}`, pathNot: `^${root.path}/$1/` },
      },
    ]),
    {
      // A page's own UI reaches its modules only through their root files and RPC entries.
      name: "page-ui-imports-module-entries",
      severity: "error",
      from: { path: "^apps/web/src/pages/([^/]+)/(?!modules/)", pathNot: tests },
      to: {
        path: "^apps/web/src/pages/$1/modules/[^/]+/[^/]+/",
        pathNot: featureController,
      },
    },
    {
      name: "app-cannot-import-module-tests",
      severity: "error",
      from: { pathNot: modulePath },
      to: { path: `^(?:${rootPaths})/[^/]+/.*${tests}` },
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
          featureController,
          startEntry,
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
      },
    },
    {
      name: "feature-usecase-is-independent",
      severity: "error",
      from: { path: pureUseCase, pathNot: ["\\.(?:server|controller)\\.ts$", tests] },
      to: {
        pathNot: ["^$1/useCases/$2/[^/]+\\.ts$", ...useCaseAllowed],
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "feature-usecase-type-only-boundary",
      severity: "error",
      from: { path: pureUseCase, pathNot: ["\\.(?:server|controller)\\.ts$", tests] },
      to: { pathNot: ["^$1/useCases/[^/]+/[^/]+\\.ts$", ...useCaseAllowed] },
    },
    {
      name: "feature-usecase-helper-is-independent",
      severity: "error",
      from: { path: pureUseCaseHelper, pathNot: ["\\.(?:server|controller)\\.ts$", tests] },
      to: { pathNot: useCaseAllowed, dependencyTypesNot: ["type-only"] },
    },
    {
      name: "feature-usecase-helper-type-only-boundary",
      severity: "error",
      from: { path: pureUseCaseHelper, pathNot: ["\\.(?:server|controller)\\.ts$", tests] },
      to: { pathNot: ["^$1/useCases/[^/]+/[^/]+\\.ts$", ...useCaseAllowed] },
    },
    {
      name: "feature-usecase-cannot-import-adapters",
      severity: "error",
      from: {
        path: [pureUseCase, pureUseCaseHelper],
        pathNot: ["\\.(?:server|controller)\\.ts$", tests],
      },
      to: { path: "\\.(?:server|controller)\\.ts$" },
    },
    {
      name: "module-domain-is-independent",
      severity: "error",
      from: { path: pureDomain, pathNot: ["\\.(?:server|controller)\\.ts$", tests] },
      to: {
        pathNot: [
          ownDomain,
          webModuleIsomorphicRoot,
          "^packages/shared/src/",
          sharedActionsRoot,
          zod,
        ],
      },
    },
    {
      // The repository interface and its in-memory adapter; the Drizzle ones end in .server.ts.
      name: "module-repo-is-independent",
      severity: "error",
      from: { path: pureRepo, pathNot: ["\\.(?:server|controller)\\.ts$", tests] },
      to: {
        pathNot: [ownDomain, ownRepos, webModuleIsomorphicRoot, "^packages/shared/src/", zod],
      },
    },
    {
      name: "shared-actions-is-independent",
      severity: "error",
      from: { path: sharedActionsRoot },
      to: { pathNot: ["^packages/shared/src/", zod] },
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
      // Each app is a unit of deployment (project-structure.md): no app imports another.
      name: "apps-are-independent",
      severity: "error",
      from: { path: "^apps/(assistant|backup|collector|web)/" },
      to: { path: "^apps/(?:assistant|backup|collector|web)/", pathNot: "^apps/$1/" },
    },
    {
      name: "rpc-cannot-import-client",
      severity: "error",
      from: { path: featureController },
      to: { path: clientUi },
    },
    {
      // A module that only its page uses may use that page's other modules, never its UI.
      name: "page-module-cannot-import-pages",
      severity: "error",
      from: { path: "^apps/web/src/pages/([^/]+)/modules/" },
      to: { path: "^apps/web/src/pages/", pathNot: "^apps/web/src/pages/$1/modules/" },
    },
    {
      name: "server-cannot-import-client",
      severity: "error",
      from: { path: serverSource },
      to: { path: clientUi },
    },
    {
      name: "cross-application-shared-is-independent",
      severity: "error",
      from: { path: "^packages/shared/" },
      to: {
        path: "^(?:apps/(?:assistant|backup|collector|web)/|packages/(?:db|infra|ui)/|@prumod/|@tanstack/|react(?:/|$)|drizzle-orm|cloudflare:|node:|zod(?:/|$)|.*node_modules/(?:@tanstack/|react(?:/|$)|react-dom/|drizzle-orm/|@neondatabase/|zod/))",
      },
    },
    {
      name: "shared-cannot-import-pages",
      severity: "error",
      from: { path: "^apps/web/src/shared/" },
      to: { path: "^apps/web/src/pages/" },
    },
    {
      name: "view-models-only-under-pages",
      comment:
        "Decision 9: *.viewModel.ts files live only under apps/web/src/pages/ (in pages/<page>/viewModels/).",
      severity: "error",
      from: {},
      to: {
        path: "\\.viewModel\\.[cm]?[jt]sx?$",
        pathNot: ["^apps/web/src/pages/", tests],
      },
    },
    {
      name: "view-models-only-under-pages-orphan",
      comment:
        "Decision 9: *.viewModel.ts files live only under apps/web/src/pages/ (even when unimported).",
      severity: "error",
      from: {
        orphan: true,
        path: "\\.viewModel\\.[cm]?[jt]sx?$",
        pathNot: ["^apps/web/src/pages/", tests],
      },
      to: {},
    },
    {
      name: "shared-cannot-import-view-models",
      comment: "Decision 9: Nothing under apps/web/src/shared/ may import a *.viewModel.ts file.",
      severity: "error",
      from: { path: "^apps/web/src/shared/" },
      to: { path: "\\.viewModel\\.[cm]?[jt]sx?$" },
    },
    {
      // Shared support code (actions, observability, theme) sits below the modules.
      name: "shared-support-cannot-import-modules",
      severity: "error",
      from: { path: "^apps/web/src/shared/(?!modules/)" },
      to: { path: "^apps/web/src/shared/modules/" },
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
