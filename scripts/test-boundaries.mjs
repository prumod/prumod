import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseSync } from "@swc/core";

export const boundaryConfigs = {
  unit: "vitest.unit.config.ts",
  integration: "vitest.integration.config.ts",
  system: "vitest.system.config.ts",
};

const sourceFile = /\.(?:[cm]?[jt]sx?)$/;

const include = [
  "apps/web/src/**/*.{spec,test}.{ts,tsx}",
  "apps/collector/src/**/*.{spec,test}.ts",
  "apps/collector/tests/**/*.{spec,test}.ts",
  "apps/assistant/src/**/*.{spec,test}.ts",
  "apps/assistant/tests/**/*.{spec,test}.ts",
  "apps/backup/tests/**/*.{spec,test}.ts",
  "packages/*/src/**/*.{spec,test}.{ts,tsx}",
  "packages/*/scripts/**/*.{spec,test}.ts",
  "scripts/**/*.{spec,test}.ts",
  "apps/web/tests/{acceptance,typical}/integration/**/*.{spec,test}.{ts,tsx}",
  "apps/web/tests/typical/useCaseReturnTypes.test.ts",
  "apps/web/tests/typical/repositoryReturnTypes.test.ts",
  "tests/system/**/*.{spec,test}.ts",
  "tools/oxlint/pattern-naming/**/*.test.ts",
  "tools/oxlint/comment-ban/**/*.test.ts",
];

const workspaceAliases = new Map([
  ["@prumod/auth", "packages/auth/src/index.ts"],
  ["@prumod/config", "packages/config/src/index.ts"],
  ["@prumod/db", "packages/db/src/index.ts"],
  ["@prumod/infra", "packages/infra/src/index.ts"],
  ["@prumod/shared", "packages/shared/src/index.ts"],
]);

const integrationSpecifiers = /^(?:@prumod\/db|drizzle-orm|pg|@playwright\/test)$/;

const integrationPath =
  /(?:disposableDatabase|DatabaseLoteStore|createDisposableDatabase|Drizzle|NeonWrite|ControlledDiario|controlledDiario|textPdf|pg_dump|pg_restore)/;

const systemPath =
  /(?:createTestApplication|testSupport|serverFunctions|SystemWorld|dist\/server|tests\/system|start-browser-test-server)/;

function parseImports(file) {
  const source = readFileSync(file, "utf8");

  const body = parseSync(source, {
    syntax: "typescript",
    tsx: file.endsWith(".tsx"),
    target: "es2022",
  }).body;

  return body.filter((node) => node.type === "ImportDeclaration").map((node) => node.source.value);
}

function candidates(file) {
  const stem = file.replace(/\.[cm]?[jt]sx?$/, "");

  return [file, `${stem}.ts`, `${stem}.tsx`, `${stem}.js`, `${stem}.jsx`, join(file, "index.ts")];
}

function resolveImport(root, importer, specifier) {
  if (specifier.startsWith("node:")) return null;

  const alias = [...workspaceAliases].find(
    ([name]) => specifier === name || specifier.startsWith(name + "/"),
  );

  const base = alias
    ? alias[1].replace(/\/index\.ts$/, "/") + specifier.slice(alias[0].length).replace(/^\//, "")
    : specifier.startsWith(".")
      ? join(dirname(importer), specifier)
      : null;

  if (base === null) return null;

  return (
    candidates(base)
      .map((candidate) => resolve(root, candidate))
      .find((candidate) => existsSync(candidate) && sourceFile.test(candidate)) ?? null
  );
}

function allTestFiles(root) {
  return globSync(include, { cwd: root, nodir: true }).map((file) => file.replaceAll("\\", "/"));
}

function signalsOf(root, file, visited = new Set()) {
  const absolute = resolve(root, file);

  if (visited.has(absolute)) return { integration: false, system: false };
  visited.add(absolute);

  const specifiers = parseImports(absolute);

  const signals = specifiers.reduce(
    (result, specifier) => {
      const imported = resolveImport(root, absolute, specifier);
      const path = imported === null ? specifier : relative(root, imported).replaceAll("\\", "/");

      const next =
        imported !== null && path.includes("tests/support/")
          ? signalsOf(root, path, visited)
          : { integration: false, system: false };

      return {
        integration:
          result.integration ||
          integrationSpecifiers.test(specifier) ||
          integrationPath.test(path) ||
          next.integration,
        system: result.system || systemPath.test(path) || next.system,
      };
    },
    { integration: false, system: false },
  );

  return signals;
}

export function boundaryOf(root, file) {
  const path = file.replaceAll("\\", "/");
  const signals = signalsOf(root, path);

  if (signals.system || path.startsWith("tests/system/")) return "system";

  if (signals.integration) return "integration";

  return "unit";
}

export function testFiles(root) {
  return allTestFiles(root);
}

export function filesForBoundary(root, boundary) {
  if (!Object.hasOwn(boundaryConfigs, boundary))
    throw new Error(`Unknown test boundary: ${boundary}`);

  return allTestFiles(root).filter((file) => boundaryOf(root, file) === boundary);
}

export function boundaryReport(root) {
  return Object.fromEntries(
    Object.keys(boundaryConfigs).map((boundary) => [boundary, filesForBoundary(root, boundary)]),
  );
}

export function configOfBoundary(config) {
  return Object.entries(boundaryConfigs).find(([, candidate]) => candidate === config)?.[0];
}
