import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));
const sandbox = mkdtempSync(join(tmpdir(), "prumod-boundaries-"));

// One concrete folder per module root in .dependency-cruiser.cjs, with the root's rule name.
const roots = [
  { path: "apps/collector/src/modules", name: "apps-collector-src-modules" },
  { path: "apps/web/src/pages", name: "apps-web-src-pages" },
  { path: "apps/web/src/pages/one/modules", name: "apps-web-src-page-modules" },
  { path: "apps/web/src/shared/modules", name: "apps-web-src-shared-modules" },
  { path: "apps/web/src/shared", name: "apps-web-src-shared" },
  { path: "packages/shared/src", name: "packages-shared-src" },
];

function write(path, content) {
  const target = join(sandbox, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function importing(from, to) {
  let path = relative(dirname(from), to).replaceAll("\\", "/").replace(/\.ts$/, "");

  if (!path.startsWith(".")) path = `./${path}`;

  return `import { value } from "${path}"; export { value };\n`;
}

function cruise(expectedRule) {
  const result = spawnSync(
    process.execPath,
    [
      join(repository, "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs"),
      "--config",
      join(repository, ".dependency-cruiser.cjs"),
      // The sandbox holds only the folders the proofs wrote.
      ...["apps/backup", "apps/collector", "apps/web", "packages"].filter((path) =>
        existsSync(join(sandbox, path)),
      ),
    ],
    { cwd: sandbox, encoding: "utf8" },
  );

  if (result.error) throw result.error;
  const output = `${result.stdout}\n${result.stderr}`;

  if (expectedRule) {
    assert.ok(result.status !== null && result.status > 0, output);
    assert.ok(output.includes(expectedRule), output);
  } else {
    assert.equal(result.status, 0, output);
  }
}

function prove(from, to, rule) {
  write(from, importing(from, to));
  cruise(rule);
  write(from, "export const value = 1;\n");
  cruise();
  console.log(`PASS: ${rule} rejects the import; restored graph passes.`);
}

try {
  for (const { path: root } of roots) {
    write(
      `${root}/one/entry.ts`,
      importing(`${root}/one/entry.ts`, `${root}/one/implementation/value.ts`),
    );
    write(`${root}/one/implementation/value.ts`, "export const value = 1;\n");
    write(
      `${root}/one/implementation/value.spec.ts`,
      importing(`${root}/one/implementation/value.spec.ts`, `${root}/one/implementation/value.ts`),
    );
    write(
      `${root}/one/entry.spec.ts`,
      importing(`${root}/one/entry.spec.ts`, `${root}/one/entry.ts`),
    );
    write(`${root}/two/entry.ts`, "export const value = 1;\n");
  }

  // A shared module (shared/modules/<m>/) and a page module (pages/<page>/modules/<m>/).
  const shared = "apps/web/src/shared/modules/one";
  const pageModule = "apps/web/src/pages/one/modules/one";

  write("packages/db/src/index.ts", "export const value = 1;\n");
  write("packages/infra/alchemy.run.ts", "export const value = 1;\n");
  write("packages/ui/src/probe.ts", "export const value = 1;\n");
  write(
    "apps/web/src/main.ts",
    importing("apps/web/src/main.ts", "apps/web/src/pages/one/entry.ts"),
  );
  write(
    "apps/web/tests/acceptance/integration/example.spec.ts",
    importing("apps/web/tests/acceptance/integration/example.spec.ts", `${shared}/entry.ts`),
  );
  write(
    "apps/web/src/routes/api/example.ts",
    importing("apps/web/src/routes/api/example.ts", `${shared}/entry.ts`),
  );
  // The assistant's evaluation (apps/web/evals) is an app folder: it imports module roots only.
  write(
    "apps/web/evals/assistant/example.ts",
    importing("apps/web/evals/assistant/example.ts", `${shared}/entry.ts`),
  );
  cruise();
  console.log(
    "PASS: public entry points, route-to-server imports, own-module tests, integration tests, and the evaluation's module roots.",
  );

  for (const { path: root, name } of roots) {
    prove(
      `${root}/two/probe.ts`,
      `${root}/one/implementation/value.ts`,
      `entrypoint-boundary-${name}`,
    );
    prove(`${root}/two/probe.spec.ts`, `${root}/one/entry.spec.ts`, `tests-private-${name}`);
  }

  prove(
    "apps/web/src/main.ts",
    "apps/web/src/pages/one/implementation/value.ts",
    "entrypoint-boundary-from-app",
  );
  prove(
    "apps/web/tests/acceptance/integration/example.spec.ts",
    `${shared}/implementation/value.ts`,
    "entrypoint-boundary-from-app",
  );
  prove(
    "apps/web/evals/assistant/probe.ts",
    `${shared}/implementation/value.ts`,
    "entrypoint-boundary-from-app",
  );
  prove(
    "apps/web/src/pages/two/probe.ts",
    "apps/web/src/pages/two/probe.spec.ts",
    "production-cannot-import-tests",
  );
  prove(
    "apps/web/tests/acceptance/integration/example.spec.ts",
    `${shared}/entry.spec.ts`,
    "app-cannot-import-module-tests",
  );

  // Server-only code is marked by the .server suffix, in any folder.
  write(`${shared}/one.server.ts`, "export const value = 1;\n");
  prove(
    "apps/web/src/pages/two/probe.ts",
    `${shared}/one.server.ts`,
    "client-cannot-import-server",
  );

  const page = "apps/web/src/pages/one/entry.ts";
  const rpc = `${shared}/useCases/action/action.controller.ts`;
  const useCase = `${shared}/useCases/action/action.ts`;
  const otherUseCase = `${shared}/useCases/other/other.ts`;
  const adapter = `${shared}/infra/outgoing/data/data.server.ts`;

  for (const path of [rpc, useCase, adapter]) write(path, "export const value = 1;\n");
  write(page, importing(page, rpc));
  write(rpc, importing(rpc, useCase));
  write(adapter, importing(adapter, "packages/db/src/index.ts"));
  cruise();
  write(rpc, importing(rpc, adapter));
  cruise();
  console.log("PASS: page UI → module RPC → use case / server adapter → database.");
  prove(page, adapter, "client-cannot-import-server");
  prove(useCase, adapter, "feature-usecase-cannot-import-adapters");
  prove(useCase, rpc, "feature-usecase-cannot-import-adapters");
  const useCaseHelper = `${shared}/useCases/helper.ts`;
  write(otherUseCase, "export type Other = number; export const value = 1;\n");
  write(useCaseHelper, "export const value = 1;\n");
  // Same-module use case → use-case helper (allowed), type-only → other use case (allowed), value → other use case (rejected).
  write(useCase, importing(useCase, useCaseHelper));
  cruise();
  write(useCase, 'import type { Other } from "../other/other"; export type T = Other;\n');
  cruise();
  write(useCase, "export const value = 1;\n");
  prove(useCase, otherUseCase, "feature-usecase-is-independent");
  // Use-case helper gets the same isolation as a use case: no infra or server/RPC adapters.
  prove(useCaseHelper, adapter, "feature-usecase-cannot-import-adapters");
  prove(useCaseHelper, rpc, "feature-usecase-cannot-import-adapters");
  prove(useCaseHelper, "packages/db/src/index.ts", "feature-usecase-helper-is-independent");
  // Cross-module: another module's framework-free root is allowed, its use case is not.
  write("apps/web/src/shared/modules/two/two.ts", "export const value = 1;\n");
  write("apps/web/src/shared/modules/two/useCases/secret/secret.ts", "export const value = 1;\n");
  write(useCase, importing(useCase, "apps/web/src/shared/modules/two/two.ts"));
  cruise();
  write(useCase, "export const value = 1;\n");
  prove(
    useCase,
    "apps/web/src/shared/modules/two/useCases/secret/secret.ts",
    "entrypoint-boundary-apps-web-src-shared-modules",
  );
  console.log(
    "PASS: use-case helper role, same-module type-only use-case import, and cross-module root import.",
  );
  const domainRule = `${shared}/domain/rule.ts`;
  const domainException = `${shared}/domain/exceptions/refused.exception.ts`;
  write(domainException, "export const value = 1;\n");
  write(domainRule, importing(domainRule, domainException));
  write(useCase, importing(useCase, domainException));
  cruise();
  write(domainRule, "export const value = 1;\n");
  write(useCase, importing(useCase, domainRule));
  cruise();
  write(useCase, "export const value = 1;\n");
  prove(domainRule, useCase, "module-domain-is-independent");
  prove(domainRule, adapter, "module-domain-is-independent");
  prove(domainException, useCase, "module-domain-is-independent");
  // Only <name>.exception.ts files in domain/exceptions/ count as the domain's own.
  const exceptionFolderHelper = `${shared}/domain/exceptions/lookup.ts`;
  write(exceptionFolderHelper, "export const value = 1;\n");
  prove(domainRule, exceptionFolderHelper, "module-domain-is-independent");
  prove(domainException, adapter, "module-domain-is-independent");

  for (const target of ["packages/db/src/index.ts", `${shared}/entry.ts`, page]) {
    prove(useCase, target, "feature-usecase-is-independent");
  }

  prove(rpc, page, "rpc-cannot-import-client");
  write(useCase, 'import { request as value } from "node:http"; export { value };\n');
  cruise("feature-usecase-is-independent");
  write(useCase, "export const value = 1;\n");
  write("packages/shared/src/one/pure.ts", "export const value = 1;\n");
  write(useCase, importing(useCase, "packages/shared/src/one/pure.ts"));
  cruise();
  prove(
    "packages/shared/src/one/pure.ts",
    "packages/infra/alchemy.run.ts",
    "cross-application-shared-is-independent",
  );
  write("apps/collector/src/compositionRoot.ts", "export const value = 1;\n");
  prove(
    "packages/shared/src/one/pure.ts",
    "apps/collector/src/compositionRoot.ts",
    "cross-application-shared-is-independent",
  );
  prove("apps/web/src/routes/index.tsx", adapter, "client-cannot-import-server");

  for (const packageName of ["react", "@tanstack/react-start", "drizzle-orm"]) {
    const target = `node_modules/${packageName}/index.ts`;
    write(target, "export const value = 1;\n");
    prove(useCase, target, "feature-usecase-is-independent");
    prove("packages/shared/src/one/pure.ts", target, "cross-application-shared-is-independent");
  }

  // Indirect UI imports cannot hide server-only dependencies in a generic app helper.
  write("apps/web/src/bridge.ts", "export const value = 1;\n");
  write(page, importing(page, "apps/web/src/bridge.ts"));
  prove("apps/web/src/bridge.ts", "packages/db/src/index.ts", "client-cannot-import-server");
  prove("apps/web/src/bridge.ts", adapter, "client-cannot-import-server");
  prove(
    "packages/shared/src/two/probe.ts",
    "packages/db/src/index.ts",
    "cross-application-shared-is-independent",
  );

  for (const target of ["packages/db/src/index.ts", "packages/infra/alchemy.run.ts"]) {
    prove("apps/web/src/pages/two/probe.ts", target, "client-cannot-import-server");
    prove("packages/ui/src/probe.ts", target, "client-cannot-import-server");
  }

  // The composition file (src/*.server.ts) wires module roots, shared or page-owned; never page UI.
  const composition = "apps/web/src/compositionRoot.server.ts";
  write(`${shared}/one.ts`, "export const value = 1;\n");
  write(`${pageModule}/one.ts`, "export const value = 1;\n");
  write(composition, importing(composition, `${shared}/one.ts`));
  cruise();
  write(composition, importing(composition, `${pageModule}/one.ts`));
  cruise();
  write(composition, "export const value = 1;\n");
  console.log("PASS: the composition file imports shared and page module roots.");
  prove(composition, page, "server-cannot-import-client");
  write("apps/web/src/pages/one/view.tsx", "export const value = 1;\n");
  prove(composition, "apps/web/src/pages/one/view.tsx", "server-cannot-import-client");
  prove(adapter, page, "server-cannot-import-client");

  // A page module belongs to its page: that page's UI uses its root, other pages cannot.
  write(page, importing(page, `${pageModule}/one.ts`));
  cruise();
  write(page, "export const value = 1;\n");
  console.log("PASS: a page imports its own page module's root.");
  prove(page, `${pageModule}/implementation/value.ts`, "page-ui-imports-module-entries");
  prove(
    "apps/web/src/pages/two/probe.ts",
    `${pageModule}/one.ts`,
    "entrypoint-boundary-apps-web-src-pages",
  );
  // A page's view models are public to app code and tests, not to other pages.
  const viewModel = "apps/web/src/pages/one/viewModels/loteTable.viewModel.ts";
  const viewModelTest = "apps/web/tests/acceptance/integration/viewModel.spec.ts";
  write(viewModel, "export const value = 1;\n");
  write(viewModelTest, importing(viewModelTest, viewModel));
  cruise();
  write(viewModelTest, "export const value = 1;\n");
  console.log("PASS: app code and tests import a page's view model.");
  prove("apps/web/src/pages/two/probe.ts", viewModel, "entrypoint-boundary-apps-web-src-pages");
  prove(`${shared}/entry.ts`, viewModel, "shared-cannot-import-view-models");
  // Decision 9: *.viewModel.ts files live only under apps/web/src/pages/ (orphan and imported).
  const misplacedViewModel = `${shared}/domain/bad.viewModel.ts`;
  write(misplacedViewModel, "export const value = 1;\n");
  cruise("view-models-only-under-pages-orphan");
  write(`${shared}/entry.ts`, importing(`${shared}/entry.ts`, misplacedViewModel));
  cruise("view-models-only-under-pages");
  write(`${shared}/entry.ts`, "export const value = 1;\n");
  rmSync(join(sandbox, misplacedViewModel));
  cruise();
  console.log(
    "PASS: view-models-only-under-pages rejects a *.viewModel.ts outside apps/web/src/pages/.",
  );
  prove(`${pageModule}/entry.ts`, page, "page-module-cannot-import-pages");
  prove(`${shared}/entry.ts`, page, "shared-cannot-import-pages");

  // A module's repos/<name>/ folder: the root may export the repository interface and the in-memory
  // adapter; neither may reach the Drizzle adapter, which ends in .server.ts.
  write("apps/web/src/shared/actions/actions.ts", "export const value = 1;\n");
  write(`${shared}/domain/entity.ts`, "export const value = 1;\n");
  const webRepo = `${shared}/repos/one/one.repository.ts`;
  const webFake = `${shared}/repos/one/InMemoryOneRepositorySpy.ts`;
  const webDrizzle = `${shared}/repos/one/DrizzleOneRepository.server.ts`;
  write(webRepo, importing(webRepo, `${shared}/domain/entity.ts`));
  write(webFake, importing(webFake, webRepo));
  write(webDrizzle, importing(webDrizzle, "node_modules/drizzle-orm/index.ts"));
  write(`${shared}/one.ts`, importing(`${shared}/one.ts`, webFake));
  write(useCase, importing(useCase, webRepo));
  cruise();
  write(useCase, importing(useCase, "apps/web/src/shared/actions/actions.ts"));
  cruise();
  // A Client is an adapter pattern like a Source (CODING_STANDARDS): its abstraction sits in infra/outgoing/<name>/.
  const webClient = `${shared}/infra/outgoing/alerts/alert.client.ts`;
  write(webClient, "export const value = 1;\n");
  write(useCase, importing(useCase, webClient));
  cruise();
  write(useCase, "export const value = 1;\n");
  console.log(
    "PASS: a module root exports its repository interface and in-memory adapter; use cases use the interface, a client abstraction and shared/actions.",
  );
  prove(`${shared}/one.ts`, webDrizzle, "client-cannot-import-server");
  prove(useCase, webDrizzle, "feature-usecase-cannot-import-adapters");
  prove(webRepo, webDrizzle, "module-repo-is-independent");
  prove(webFake, "node_modules/drizzle-orm/index.ts", "module-repo-is-independent");
  prove(`${shared}/domain/entity.ts`, webDrizzle, "module-domain-is-independent");
  prove(
    "apps/web/src/shared/two/probe.ts",
    `${shared}/one.ts`,
    "shared-support-cannot-import-modules",
  );
  prove("packages/shared/src/two/probe.ts", page, "cross-application-shared-is-independent");
  prove(
    "packages/shared/src/two/probe.ts",
    `${shared}/entry.ts`,
    "cross-application-shared-is-independent",
  );
  // The collector: use case → domain, abstractions → packages/shared; adapters and main.ts may use
  // the database. An abstraction (repos/<name>/<name>.repository.ts) sits next to its adapters.
  const collectorUseCase = "apps/collector/src/modules/one/useCases/collect/collect.useCase.ts";
  const collectorDomain = "apps/collector/src/modules/one/domain/rule.ts";
  const collectorInfra = "apps/collector/src/modules/one/infra/outgoing/data/data.ts";
  const collectorRepository = "apps/collector/src/modules/one/repos/one/one.repository.ts";
  const collectorAdapter = "apps/collector/src/modules/one/repos/one/DrizzleOneRepository.ts";
  const collectorAlerts = "apps/collector/src/modules/one/infra/outgoing/alerts";
  const collectorClient = `${collectorAlerts}/alert.client.ts`;
  const collectorClientAdapter = `${collectorAlerts}/HttpAlertClient.ts`;
  write(collectorDomain, importing(collectorDomain, "packages/shared/src/one/pure.ts"));
  write(collectorRepository, importing(collectorRepository, collectorDomain));
  write(collectorClient, importing(collectorClient, collectorDomain));
  write(collectorClientAdapter, importing(collectorClientAdapter, "packages/db/src/index.ts"));
  write(collectorUseCase, importing(collectorUseCase, collectorRepository));
  write(collectorInfra, importing(collectorInfra, "packages/db/src/index.ts"));
  write(collectorAdapter, importing(collectorAdapter, "packages/db/src/index.ts"));
  write(
    "apps/collector/src/main.ts",
    importing("apps/collector/src/main.ts", "apps/collector/src/modules/one/entry.ts"),
  );
  cruise();
  write(collectorUseCase, importing(collectorUseCase, collectorClient));
  cruise();
  console.log(
    "PASS: collector use case → repository or client abstraction → domain → shared; adapters → database.",
  );
  write(collectorUseCase, "export const value = 1;\n");
  write(collectorRepository, "export const value = 1;\n");
  prove(collectorUseCase, collectorAdapter, "collector-usecase-is-independent");
  prove(collectorRepository, collectorAdapter, "collector-abstraction-is-independent");
  prove(collectorRepository, "packages/db/src/index.ts", "collector-abstraction-is-independent");
  write(collectorClient, "export const value = 1;\n");
  prove(collectorClient, collectorClientAdapter, "collector-abstraction-is-independent");
  write(collectorDomain, "export const value = 1;\n");
  prove(collectorUseCase, collectorInfra, "collector-usecase-is-independent");
  prove(collectorUseCase, "packages/db/src/index.ts", "collector-usecase-is-independent");
  prove(collectorUseCase, "node_modules/drizzle-orm/index.ts", "collector-usecase-is-independent");
  prove(collectorDomain, collectorUseCase, "collector-domain-is-independent");
  prove(collectorDomain, collectorInfra, "collector-domain-is-independent");
  prove(
    "apps/collector/src/main.ts",
    "apps/web/src/shared/modules/one/entry.ts",
    "apps-are-independent",
  );
  prove(
    "apps/web/src/shared/modules/two/probe.ts",
    "apps/collector/src/main.ts",
    "apps-are-independent",
  );

  // The backup app (apps/backup, #270) is a deployment of its own: it imports no other app, no app
  // imports it, and packages/shared never imports it.
  write("apps/backup/src/probe.ts", "export const value = 1;\n");
  write("apps/collector/src/probe.ts", "export const value = 1;\n");
  write("apps/web/src/probe.ts", "export const value = 1;\n");
  write("packages/shared/src/probe.ts", "export const value = 1;\n");
  prove("apps/backup/src/probe.ts", "apps/collector/src/probe.ts", "apps-are-independent");
  prove("apps/backup/src/probe.ts", "apps/web/src/probe.ts", "apps-are-independent");
  prove("apps/collector/src/probe.ts", "apps/backup/src/probe.ts", "apps-are-independent");
  prove("apps/web/src/probe.ts", "apps/backup/src/probe.ts", "apps-are-independent");
  prove(
    "packages/shared/src/probe.ts",
    "apps/backup/src/probe.ts",
    "cross-application-shared-is-independent",
  );
  write(
    "apps/backup/src/probe.ts",
    importing("apps/backup/src/probe.ts", "packages/shared/src/probe.ts"),
  );
  cruise();
  console.log("PASS: apps/backup → packages/shared is allowed.");
  write("apps/backup/src/probe.ts", "export const value = 1;\n");
  write(
    "apps/web/src/pages/two/cycle.ts",
    importing("apps/web/src/pages/two/cycle.ts", "apps/web/src/pages/two/probe.ts"),
  );
  prove("apps/web/src/pages/two/probe.ts", "apps/web/src/pages/two/cycle.ts", "no-circular");
  prove(
    "apps/web/src/pages/two/probe.ts",
    "apps/web/src/pages/two/missing.ts",
    "no-unresolved-imports",
  );
} finally {
  // Remove only the isolated temporary project created by this process.
  rmSync(sandbox, { recursive: true, force: true });
}
