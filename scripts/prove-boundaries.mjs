import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../", import.meta.url));
const sandbox = mkdtempSync(join(tmpdir(), "prumod-boundaries-"));

const roots = [
  "apps/collector/src/modules",
  "apps/web/src/pages",
  "apps/web/src/shared",
  "apps/web/src/server/modules",
  "apps/web/src/server/shared",
  "packages/shared/src",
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
      "apps/collector",
      "apps/web",
      "packages",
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
  for (const root of roots) {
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

  write("packages/db/src/index.ts", "export const value = 1;\n");
  write("packages/infra/alchemy.run.ts", "export const value = 1;\n");
  write("packages/ui/src/probe.ts", "export const value = 1;\n");
  write(
    "apps/web/src/main.ts",
    importing("apps/web/src/main.ts", "apps/web/src/pages/one/entry.ts"),
  );
  write(
    "apps/web/tests/acceptance/integration/example.spec.ts",
    importing(
      "apps/web/tests/acceptance/integration/example.spec.ts",
      "apps/web/src/server/modules/one/entry.ts",
    ),
  );
  write(
    "apps/web/src/routes/api/example.ts",
    importing("apps/web/src/routes/api/example.ts", "apps/web/src/server/modules/one/entry.ts"),
  );
  cruise();
  console.log(
    "PASS: public entry points, route-to-server imports, own-module tests, and integration tests.",
  );

  for (const root of roots) {
    const ruleName = `entrypoint-boundary-${root.replaceAll("/", "-")}`;
    prove(`${root}/two/probe.ts`, `${root}/one/implementation/value.ts`, ruleName);
    prove(
      `${root}/two/probe.spec.ts`,
      `${root}/one/entry.spec.ts`,
      `tests-private-${root.replaceAll("/", "-")}`,
    );
  }

  prove(
    "apps/web/src/main.ts",
    "apps/web/src/pages/one/implementation/value.ts",
    "entrypoint-boundary-from-app",
  );
  prove(
    "apps/web/tests/acceptance/integration/example.spec.ts",
    "apps/web/src/server/modules/one/implementation/value.ts",
    "entrypoint-boundary-from-app",
  );
  prove(
    "apps/web/src/pages/two/probe.ts",
    "apps/web/src/pages/two/probe.spec.ts",
    "production-cannot-import-tests",
  );
  prove(
    "apps/web/tests/acceptance/integration/example.spec.ts",
    "apps/web/src/server/modules/one/entry.spec.ts",
    "app-cannot-import-module-tests",
  );
  prove(
    "apps/web/src/pages/two/probe.ts",
    "apps/web/src/server/modules/one/entry.ts",
    "client-cannot-import-server",
  );

  const page = "apps/web/src/pages/one/entry.ts";
  const rpc = "apps/web/src/pages/one/useCases/action/action.functions.ts";
  const useCase = "apps/web/src/pages/one/useCases/action/action.ts";
  const otherUseCase = "apps/web/src/pages/one/useCases/other/other.ts";
  const adapter = "apps/web/src/pages/one/infra/data.server.ts";

  for (const path of [rpc, useCase, adapter]) write(path, "export const value = 1;\n");
  write(page, importing(page, rpc));
  write(rpc, importing(rpc, useCase));
  write(adapter, importing(adapter, "packages/db/src/index.ts"));
  cruise();
  write(rpc, importing(rpc, adapter));
  cruise();
  console.log("PASS: same-feature UI → RPC → application/server adapter → database.");
  prove(page, adapter, "client-cannot-import-server");
  prove("apps/web/src/pages/two/probe.ts", rpc, "entrypoint-boundary-apps-web-src-pages");
  prove(useCase, adapter, "feature-usecase-cannot-import-adapters");
  prove(useCase, rpc, "feature-usecase-cannot-import-adapters");
  const useCaseHelper = "apps/web/src/pages/one/useCases/helper.ts";
  write(otherUseCase, "export type Other = number; export const value = 1;\n");
  write(useCaseHelper, "export const value = 1;\n");
  // Same-feature use case → use-case helper (allowed), type-only → other use case (allowed), value → other use case (rejected).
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
  // Cross-feature: another feature's use case is rejected; its framework-free root file is allowed.
  write("apps/web/src/pages/two/two.ts", "export const value = 1;\n");
  write("apps/web/src/pages/two/useCases/secret/secret.ts", "export const value = 1;\n");
  write(useCase, importing(useCase, "apps/web/src/pages/two/two.ts"));
  cruise();
  write(useCase, "export const value = 1;\n");
  prove(
    useCase,
    "apps/web/src/pages/two/useCases/secret/secret.ts",
    "entrypoint-boundary-apps-web-src-pages",
  );
  console.log(
    "PASS: use-case helper role, same-feature type-only use-case import, and cross-feature root import.",
  );
  const domainRule = "apps/web/src/pages/one/domain/rule.ts";
  write(domainRule, "export const value = 1;\n");
  write(useCase, importing(useCase, domainRule));
  cruise();
  write(useCase, "export const value = 1;\n");
  prove(domainRule, useCase, "feature-domain-is-independent");
  prove(domainRule, adapter, "feature-domain-is-independent");

  for (const target of [
    "packages/db/src/index.ts",
    "apps/web/src/server/modules/one/entry.ts",
    "apps/web/src/pages/one/entry.ts",
  ]) {
    prove(useCase, target, "feature-usecase-is-independent");
  }

  prove(rpc, "apps/web/src/pages/one/entry.ts", "rpc-cannot-import-client");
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
  write("apps/collector/src/composition.ts", "export const value = 1;\n");
  prove(
    "packages/shared/src/one/pure.ts",
    "apps/collector/src/composition.ts",
    "cross-application-shared-is-independent",
  );
  prove(
    "apps/web/src/routes/index.tsx",
    "apps/web/src/server/modules/one/entry.ts",
    "client-cannot-import-server",
  );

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

  prove(
    "apps/web/src/server/modules/two/probe.ts",
    "apps/web/src/pages/one/implementation/value.ts",
    "server-cannot-import-client",
  );
  // Only the feature root file (pages/<feature>/<feature>.ts) is its public entry, and only server
  // code outside server/modules (the composition file) may import it.
  write("apps/web/src/pages/one/one.ts", "export const value = 1;\n");
  write(
    "apps/web/src/server/probe.server.ts",
    importing("apps/web/src/server/probe.server.ts", "apps/web/src/pages/one/one.ts"),
  );
  cruise();
  write("apps/web/src/server/probe.server.ts", "export const value = 1;\n");
  console.log("PASS: server-cannot-import-client allows a feature root file.");
  prove(
    "apps/web/src/server/modules/two/probe.ts",
    "apps/web/src/pages/one/one.ts",
    "server-module-cannot-import-pages",
  );

  // Isomorphic shared/actions/actions.ts and server module domain roots (server/modules/<m>/<m>.ts)
  // are allowed for use cases, RPC adapters and server composition; server adapters remain rejected.
  write("apps/web/src/shared/actions/actions.ts", "export const value = 1;\n");
  write("apps/web/src/server/modules/one/domain/entity.ts", "export const value = 1;\n");
  write(
    "apps/web/src/server/modules/one/one.ts",
    importing(
      "apps/web/src/server/modules/one/one.ts",
      "apps/web/src/server/modules/one/domain/entity.ts",
    ),
  );
  write("apps/web/src/server/modules/one/one.server.ts", "export const value = 1;\n");
  write("apps/web/src/server/modules/one/persistence/table.ts", "export const value = 1;\n");
  write(
    "apps/web/src/server/modules/billing.server/billing.server.ts",
    "export const value = 1;\n",
  );
  write(useCase, importing(useCase, "apps/web/src/shared/actions/actions.ts"));
  cruise();
  write(useCase, importing(useCase, "apps/web/src/server/modules/one/one.ts"));
  cruise();
  write(useCase, "export const value = 1;\n");
  write(rpc, importing(rpc, "apps/web/src/shared/actions/actions.ts"));
  cruise();
  write(rpc, "export const value = 1;\n");
  write(
    "apps/web/src/server/modules/two/probe.ts",
    importing("apps/web/src/server/modules/two/probe.ts", "apps/web/src/shared/actions/actions.ts"),
  );
  cruise();
  write("apps/web/src/server/modules/two/probe.ts", "export const value = 1;\n");
  prove(
    useCase,
    "apps/web/src/server/modules/one/one.server.ts",
    "feature-usecase-cannot-import-adapters",
  );
  prove(
    "apps/web/src/server/modules/one/one.ts",
    "apps/web/src/server/modules/one/one.server.ts",
    "server-module-domain-root-is-independent",
  );
  prove(
    "apps/web/src/server/modules/one/one.ts",
    "apps/web/src/server/modules/one/persistence/table.ts",
    "server-module-domain-root-is-independent",
  );
  prove(
    "apps/web/src/server/modules/one/one.ts",
    "packages/db/src/index.ts",
    "server-module-domain-root-is-independent",
  );
  prove(
    "apps/web/src/server/modules/one/one.ts",
    "node_modules/drizzle-orm/index.ts",
    "server-module-domain-root-is-independent",
  );
  prove(
    "apps/web/src/server/modules/one/domain/entity.ts",
    "apps/web/src/server/modules/one/one.server.ts",
    "server-module-domain-is-independent",
  );
  prove(
    "apps/web/src/pages/two/probe.ts",
    "apps/web/src/server/modules/billing.server/billing.server.ts",
    "client-cannot-import-server",
  );
  prove(
    useCase,
    "apps/web/src/server/modules/billing.server/billing.server.ts",
    "feature-usecase-is-independent",
  );
  console.log(
    "PASS: shared/actions and server module domain roots allowed; server re-exports and .server slugs rejected.",
  );
  // A server module's repos/<name>/ folder: the root may export the repository interface and the
  // in-memory adapter; neither may reach the Drizzle adapter, which ends in .server.ts.
  const webRepo = "apps/web/src/server/modules/one/repos/one/one.repository.ts";
  const webFake = "apps/web/src/server/modules/one/repos/one/InMemoryOneRepository.ts";
  const webDrizzle = "apps/web/src/server/modules/one/repos/one/DrizzleOneRepository.server.ts";
  write(webRepo, importing(webRepo, "apps/web/src/server/modules/one/domain/entity.ts"));
  write(webFake, importing(webFake, webRepo));
  write(webDrizzle, importing(webDrizzle, "node_modules/drizzle-orm/index.ts"));
  write(
    "apps/web/src/server/modules/one/one.ts",
    importing("apps/web/src/server/modules/one/one.ts", webFake),
  );
  cruise();
  write(
    "apps/web/src/server/modules/one/one.ts",
    importing(
      "apps/web/src/server/modules/one/one.ts",
      "apps/web/src/server/modules/one/domain/entity.ts",
    ),
  );
  console.log("PASS: a server module root exports its repository interface and in-memory adapter.");
  prove(
    "apps/web/src/server/modules/one/one.ts",
    webDrizzle,
    "server-module-domain-root-is-independent",
  );
  prove(webRepo, webDrizzle, "server-module-repo-is-independent");
  prove(webFake, "node_modules/drizzle-orm/index.ts", "server-module-repo-is-independent");
  write("apps/web/src/pages/one/accessAuthClient.ts", "export const value = 1;\n");
  prove(
    "apps/web/src/server/modules/two/probe.ts",
    "apps/web/src/pages/one/accessAuthClient.ts",
    "server-cannot-import-client",
  );
  prove(
    "packages/shared/src/two/probe.ts",
    "apps/web/src/pages/one/entry.ts",
    "cross-application-shared-is-independent",
  );
  prove(
    "packages/shared/src/two/probe.ts",
    "apps/web/src/server/modules/one/entry.ts",
    "cross-application-shared-is-independent",
  );
  prove(
    "apps/web/src/shared/two/probe.ts",
    "apps/web/src/pages/one/entry.ts",
    "frontend-shared-cannot-import-pages",
  );
  prove(
    "apps/web/src/server/shared/two/probe.ts",
    "apps/web/src/server/modules/one/entry.ts",
    "server-shared-cannot-import-domain-modules",
  );
  // The collector: use case → domain, abstractions → packages/shared; adapters and main.ts may use
  // the database. An abstraction (repos/<name>/<name>.repository.ts) sits next to its adapters.
  const collectorUseCase = "apps/collector/src/modules/one/useCases/collect/collect.useCase.ts";
  const collectorDomain = "apps/collector/src/modules/one/domain/rule.ts";
  const collectorInfra = "apps/collector/src/modules/one/infra/outgoing/data/data.ts";
  const collectorRepository = "apps/collector/src/modules/one/repos/one/one.repository.ts";
  const collectorAdapter = "apps/collector/src/modules/one/repos/one/DrizzleOneRepository.ts";
  write(collectorDomain, importing(collectorDomain, "packages/shared/src/one/pure.ts"));
  write(collectorRepository, importing(collectorRepository, collectorDomain));
  write(collectorUseCase, importing(collectorUseCase, collectorRepository));
  write(collectorInfra, importing(collectorInfra, "packages/db/src/index.ts"));
  write(collectorAdapter, importing(collectorAdapter, "packages/db/src/index.ts"));
  write(
    "apps/collector/src/main.ts",
    importing("apps/collector/src/main.ts", "apps/collector/src/modules/one/entry.ts"),
  );
  cruise();
  console.log("PASS: collector use case → repository → domain → shared; adapters → database.");
  write(collectorUseCase, "export const value = 1;\n");
  write(collectorRepository, "export const value = 1;\n");
  prove(collectorUseCase, collectorAdapter, "collector-usecase-is-independent");
  prove(collectorRepository, collectorAdapter, "collector-abstraction-is-independent");
  prove(collectorRepository, "packages/db/src/index.ts", "collector-abstraction-is-independent");
  write(collectorDomain, "export const value = 1;\n");
  prove(collectorUseCase, collectorInfra, "collector-usecase-is-independent");
  prove(collectorUseCase, "packages/db/src/index.ts", "collector-usecase-is-independent");
  prove(collectorUseCase, "node_modules/drizzle-orm/index.ts", "collector-usecase-is-independent");
  prove(collectorDomain, collectorUseCase, "collector-domain-is-independent");
  prove(collectorDomain, collectorInfra, "collector-domain-is-independent");
  prove(
    "apps/collector/src/main.ts",
    "apps/web/src/server/modules/one/entry.ts",
    "collector-and-web-are-independent",
  );
  prove(
    "apps/web/src/server/modules/two/probe.ts",
    "apps/collector/src/main.ts",
    "collector-and-web-are-independent",
  );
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
