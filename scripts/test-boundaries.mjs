import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseSync } from "@swc/core";

export const boundaryConfigs = {
  unit: "vitest.unit.config.ts",
  integration: "vitest.integration.config.ts",
  system: "vitest.system.config.ts",
};

export const propertyTests = "**/*.property.test.{ts,tsx}";
export const dbPropertyTests = "**/*.db.property.test.{ts,tsx}";

export const include = [
  "apps/web/src/**/*.{spec,test}.{ts,tsx}",
  "apps/collector/src/**/*.{spec,test}.ts",
  "apps/collector/tests/**/*.{spec,test}.ts",
  "apps/assistant/src/**/*.{spec,test}.ts",
  "apps/assistant/tests/**/*.{spec,test}.ts",
  "apps/backup/tests/**/*.{spec,test}.ts",
  "packages/*/src/**/*.{spec,test}.{ts,tsx}",
  "packages/*/scripts/**/*.{spec,test}.ts",
  "scripts/**/*.{spec,test}.ts",
  "apps/web/tests/{acceptance,typical}/{unit,integration}/**/*.{spec,test}.{ts,tsx}",
  "apps/web/tests/typical/useCaseReturnTypes.test.ts",
  "apps/web/tests/typical/repositoryReturnTypes.test.ts",
  "tests/system/**/*.{spec,test}.ts",
  "tools/oxlint/pattern-naming/**/*.test.ts",
  "tools/oxlint/comment-ban/**/*.test.ts",
];

const sourceFile = /\.[cm]?[jt]sx?$/;
const testSide = /(?:^|\/)tests\/|\.(?:spec|test)\.[cm]?[jt]sx?$/;
const databaseSpecifier = /^(?:@prumod\/db|drizzle-orm|pg|@playwright\/test)(?:\/|$)/;
const databasePackage = /^packages\/db\/src\//;

const systemModule =
  /^(?:apps\/web\/tests\/support\/(?:testSupport|serverFunctions)|apps\/collector\/tests\/support\/systemWorld)\.[cm]?ts$/;

const builtWorker = /(?:^|\/)dist\/server(?:\/|$)/;
const workerHandler = /^apps\/[^/]+\/src\/http\/createHandler\.ts$/;
const httpClient = /\/infra\/outgoing\/(?:[^/]+\/)*\w+Client\.server\.ts$/;
const typeOnlyKeys = new Set(["typeAnnotation", "typeArguments", "typeParams", "returnType"]);
const typeOnlyDeclarations = new Set(["TsInterfaceDeclaration", "TsTypeAliasDeclaration"]);
const everything = "*";

const posixPath = (root, file) => relative(root, file).replaceAll("\\", "/");

const literalOf = (expression) => {
  if (expression?.type === "StringLiteral") return expression.value;

  return expression?.type === "TemplateLiteral" && expression.expressions.length === 0
    ? expression.quasis[0].cooked
    : null;
};

function usesOf(tree) {
  if (Array.isArray(tree)) return tree.flatMap(usesOf);

  if (!(tree instanceof Object)) return [];

  if (tree.type === "Identifier") return [{ name: tree.value }];

  const dynamic =
    tree.type === "CallExpression" && tree.callee.type === "Import"
      ? literalOf(tree.arguments[0]?.expression)
      : null;

  const nested = Object.entries(tree).flatMap(([key, value]) =>
    typeOnlyKeys.has(key) ? [] : usesOf(value),
  );

  return dynamic === null ? nested : [{ specifier: dynamic }, ...nested];
}

const nameOf = (node) => node?.value;

const runtimeSpecifiers = (node) => node.specifiers.filter(({ isTypeOnly }) => !isTypeOnly);

const isTypeOnly = (node) =>
  node.typeOnly === true || (node.specifiers?.length > 0 && runtimeSpecifiers(node).length === 0);

function declarationsOf(declaration) {
  if (typeOnlyDeclarations.has(declaration.type) || declaration.declare) return [];
  const uses = usesOf(declaration);

  const names =
    declaration.type === "VariableDeclaration"
      ? declaration.declarations.flatMap(({ id }) => usesOf(id).flatMap(({ name }) => name ?? []))
      : [nameOf(declaration.identifier ?? declaration.id)];

  return names.map((name) => ({ name, uses }));
}

function importedName(specifier) {
  if (specifier.type === "ImportNamespaceSpecifier") return everything;

  if (specifier.type === "ImportDefaultSpecifier") return "default";

  return nameOf(specifier.imported ?? specifier.local);
}

function analyse(file) {
  const { body } = parseSync(readFileSync(file, "utf8"), {
    syntax: "typescript",
    tsx: file.endsWith("x"),
    target: "es2022",
  });

  const runtime = body.filter((node) => !isTypeOnly(node));
  const ofType = (type) => runtime.filter((node) => node.type === type);

  const imports = ofType("ImportDeclaration").flatMap((node) =>
    runtimeSpecifiers(node).map((specifier) => ({
      local: specifier.local.value,
      specifier: node.source.value,
      imported: importedName(specifier),
    })),
  );

  const exportLists = ofType("ExportNamedDeclaration");

  const reexports = exportLists
    .filter((node) => node.source)
    .flatMap((node) =>
      runtimeSpecifiers(node).map((specifier) => ({
        exported: nameOf(specifier.exported ?? specifier.name ?? specifier.orig),
        imported:
          specifier.type === "ExportNamespaceSpecifier" ? everything : nameOf(specifier.orig),
        specifier: node.source.value,
      })),
    );

  const exportedDeclarations = ofType("ExportDeclaration").map(({ declaration }) => declaration);
  const defaults = [...ofType("ExportDefaultDeclaration"), ...ofType("ExportDefaultExpression")];

  const declarations = [
    ...exportedDeclarations.flatMap(declarationsOf),
    ...defaults.map((node) => ({ name: "default", uses: usesOf(node) })),
    ...runtime
      .filter((node) => node.type.endsWith("Declaration") && !/^(?:Import|Export)/.test(node.type))
      .flatMap(declarationsOf),
  ];

  const exportedNames = new Map([
    ...exportedDeclarations.flatMap(declarationsOf).map(({ name }) => [name, name]),
    ...defaults.map(() => ["default", "default"]),
    ...exportLists
      .filter((node) => !node.source)
      .flatMap((node) =>
        runtimeSpecifiers(node).map((specifier) => [
          nameOf(specifier.exported ?? specifier.orig),
          nameOf(specifier.orig),
        ]),
      ),
  ]);

  return {
    imports,
    reexports,
    declarations,
    exportedNames,
    stars: ofType("ExportAllDeclaration").map((node) => node.source.value),
    sideEffects: ofType("ImportDeclaration")
      .filter((node) => node.specifiers.length === 0)
      .map((node) => node.source.value),
    statements: runtime
      .filter((node) => !/Declaration$|^ExportDefaultExpression$/.test(node.type))
      .flatMap(usesOf),
  };
}

function reachedEdges(module, requested) {
  const whole = requested.has(everything);
  const names = [...requested].filter((name) => name !== everything);

  const reachedLocals = new Set();
  const dynamic = [];

  const reach = (uses) =>
    uses.forEach(({ name, specifier }) => {
      if (specifier !== undefined) return dynamic.push(specifier);

      if (reachedLocals.has(name)) return;
      reachedLocals.add(name);
      module.declarations
        .filter((declaration) => declaration.name === name)
        .forEach((declaration) => reach(declaration.uses));
    });

  reach(module.statements);
  reach(
    whole
      ? [
          ...module.declarations.map(({ name }) => ({ name })),
          ...module.declarations.flatMap(({ uses }) => uses),
        ]
      : names.flatMap((name) =>
          module.exportedNames.has(name) ? [{ name: module.exportedNames.get(name) }] : [],
        ),
  );

  const imported = module.imports
    .filter(({ local }) => whole || reachedLocals.has(local))
    .map(({ specifier, imported: name }) => ({ specifier, name }));

  const reexported = module.reexports
    .filter(({ exported }) => whole || requested.has(exported))
    .map(({ specifier, imported: name }) => ({ specifier, name }));

  const unresolved = names.filter(
    (name) =>
      !module.exportedNames.has(name) &&
      !module.reexports.some(({ exported }) => exported === name),
  );

  const starred = module.stars.flatMap((specifier) =>
    (whole ? [everything] : unresolved).map((name) => ({ specifier, name })),
  );

  const unnamed = [...module.sideEffects, ...dynamic].map((specifier) => ({
    specifier,
    name: everything,
  }));

  return [...imported, ...reexported, ...starred, ...unnamed];
}

function workspacePackages(root) {
  return globSync("packages/*/package.json", { cwd: root }).map((manifest) => {
    const { name, exports = { ".": "./src/index.ts" } } = JSON.parse(
      readFileSync(resolve(root, manifest), "utf8"),
    );

    return { name, exports, directory: dirname(manifest) };
  });
}

function packageTarget(packages, specifier) {
  const found = packages.find(({ name }) => specifier === name || specifier.startsWith(`${name}/`));

  if (!found) return null;
  const subpath = `.${specifier.slice(found.name.length)}`;

  const target =
    found.exports[subpath] ?? found.exports["./*"]?.replaceAll("*", subpath.slice("./".length));

  return target === undefined ? null : join(found.directory, target);
}

function resolveImport(root, packages, importer, specifier) {
  const base = specifier.startsWith(".")
    ? join(dirname(importer), specifier)
    : packageTarget(packages, specifier);

  if (base === null) return null;

  const stem = base.replace(/\.[cm]?jsx?$/, "");

  const extensions = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs"];

  const candidates = [
    base,
    ...extensions.map((extension) => `${stem}.${extension}`),
    ...extensions.map((extension) => join(base, `index.${extension}`)),
  ];

  return (
    candidates
      .map((candidate) => resolve(root, candidate))
      .find(
        (candidate) =>
          sourceFile.test(candidate) && existsSync(candidate) && statSync(candidate).isFile(),
      ) ?? null
  );
}

function classifier(root) {
  const packages = workspacePackages(root);
  const modules = new Map();

  const moduleOf = (file) => {
    if (!modules.has(file)) modules.set(file, analyse(file));

    return modules.get(file);
  };

  return (testFile) => {
    const visited = new Set();
    const signals = { integration: false, system: false, client: false, handler: false };

    const visit = (file, name) => {
      const wanted = testSide.test(posixPath(root, file)) ? everything : name;
      const key = `${file}#${wanted}`;

      if (visited.has(key)) return;
      visited.add(key);

      reachedEdges(moduleOf(file), new Set([wanted])).forEach((edge) => {
        const target = resolveImport(root, packages, file, edge.specifier);
        const path = target === null ? edge.specifier : posixPath(root, target);

        const importer = posixPath(root, file);

        signals.integration ||=
          databaseSpecifier.test(edge.specifier) ||
          (databasePackage.test(path) && !databasePackage.test(importer));
        signals.system ||=
          systemModule.test(path) || builtWorker.test(edge.specifier) || builtWorker.test(path);

        signals.client ||= httpClient.test(path);
        signals.handler ||= testSide.test(importer) && workerHandler.test(path);

        if (target !== null) visit(target, edge.name);
      });
    };

    visit(resolve(root, testFile), everything);

    if (signals.system || (signals.client && signals.handler)) return "system";

    return signals.integration ? "integration" : "unit";
  };
}

export function boundaryOf(root, file) {
  return classifier(root)(file);
}

export function testFiles(root) {
  return globSync(include, { cwd: root, exclude: [propertyTests] }).map((file) =>
    file.replaceAll("\\", "/"),
  );
}

export function boundaryReport(root) {
  const classify = classifier(root);
  const byBoundary = Map.groupBy(testFiles(root), classify);

  return Object.fromEntries(
    Object.keys(boundaryConfigs).map((boundary) => [boundary, byBoundary.get(boundary) ?? []]),
  );
}

export function filesForBoundary(root, boundary) {
  if (!Object.hasOwn(boundaryConfigs, boundary))
    throw new Error(`Unknown test boundary: ${boundary}`);

  return boundaryReport(root)[boundary];
}
