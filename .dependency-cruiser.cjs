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

const webModuleRoot = `^${webModules}/(?<mod>[a-z][A-Za-z0-9]*)/\\k<mod>(?:\\.server)?\\.ts$`;
const webModuleIsomorphicRoot = `^${webModules}/(?<mod>[a-z][A-Za-z0-9]*)/\\k<mod>\\.ts$`;

const serverRoutes = "^apps/web/src/routes/(?:api/|healthz\\.ts$)";
const featureController = `^${webModules}/[^/]+/useCases/[^/]+/[^/]+\\.controller\\.[jt]s$`;

const pageViewModel = "^apps/web/src/pages/[^/]+/viewModels/[^/]+\\.viewModel\\.ts$";

const serverSource =
  "^(?:apps/web/src/(?:worker\\.ts$|start\\.ts$|env\\.server|services)|apps/web/src/.*\\.server\\.[jt]sx?$)";

const serverTarget =
  "^(?:apps/web/src/(?:worker\\.ts$|env\\.server|services)|.*\\.server\\.[jt]sx?$|packages/(?:db|infra)/|@prumod/(?:db|infra)(?:/|$)|cloudflare:)";

const clientUi = "^apps/web/src/(?:pages/[^/]+/(?!modules/)|.*\\.tsx$)";

const pureUseCase = `^(${webModules}/[^/]+)/useCases/([^/]+)/[^/]+\\.ts$`;
const pureUseCaseHelper = `^(${webModules}/[^/]+)/useCases/[^/]+\\.ts$`;
const pureDomain = `^(${webModules}/[^/]+)/domain/(?:exceptions/)?[^/]+\\.ts$`;
const pureRepo = `^(${webModules}/[^/]+)/repos/[^/]+/[^/]+\\.ts$`;
const sharedActionsRoot = "^apps/web/src/shared/actions/actions\\.ts$";
const zod = "^(?:zod(?:/|$)|.*node_modules/zod/)";
const notAdapter = "(?!.*\\.(?:server|controller)\\.ts$)";

const ownAbstraction =
  "^$1/(?:repos|infra/outgoing)/[^/]+/[a-z][A-Za-z0-9]*\\.(?:repository|runtime|source|client)\\.ts$";

const ownDomain = `^$1/domain/(?:exceptions/${notAdapter}[^/]+\\.exception|${notAdapter}[^/]+)\\.ts$`;
const ownRepos = `^$1/repos/[^/]+/${notAdapter}[^/]+\\.ts$`;

const useCaseAllowed = [
  "^$1/useCases/[^/]+\\.ts$",
  ownDomain,
  ownAbstraction,
  webModuleIsomorphicRoot,
  "^packages/shared/src/",
  sharedActionsRoot,
  zod,
];

const collectorUseCase = "^apps/collector/src/modules/([^/]+)/useCases/([^/]+)/[^/]+\\.ts$";
const collectorDomain = "^apps/collector/src/modules/([^/]+)/domain/[^/]+\\.ts$";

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
      name: "shared-support-cannot-import-modules",
      severity: "error",
      from: { path: "^apps/web/src/shared/(?!modules/)" },
      to: { path: "^apps/web/src/shared/modules/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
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
    parser: "swc",
    doNotFollow: { path: "node_modules" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "node", "default"],
      extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"],
    },
  },
};
