import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix, resolve } from "node:path";
import { parseSync } from "@swc/core";

// Two guards on the test suite itself (retrospective of spec #337). Both read the working tree
// (tracked files plus new files that are not ignored), so a file you have not yet staged counts.
// `scripts/prove-test-guards.mjs` proves the rules on in-memory fixtures.
//
// 1. Every repository port with both adapters has a shared contract test (TESTING.md). Under every
//    `repos/<name>/` folder, at any depth, a class that `implements` a port (an interface declared in
//    a `*.repository.ts` file of that folder, or any name ending in `Repository`) is an adapter:
//    `InMemory*` classes are in-memory spies and `Drizzle*` classes are Drizzle repositories. A port
//    with at least one of each needs one `*.repository.contract.test.ts` in that folder whose runtime
//    imports (named, default or namespace; not `import type`, not comments) reach every one of its
//    adapters. A re-export through a barrel counts when it resolves to the adapter's class. A mapper
//    or other file that implements no port is not an adapter. Only relative specifiers resolve.
// 2. No orphan test files: every `*.test.ts(x)` / `*.spec.ts(x)` is listed by Vitest, through the
//    root `vitest.config.ts` or the learning config. Vitest's own listing decides, so there is no
//    second list of globs. Playwright discovers only the specs that playwright-bdd generates into the
//    untracked `.features-gen`, so it claims no source file.

// Folders whose ports lack a contract test today. Each entry names the issue that adds it; remove
// the entry in the pull request that adds the test. Never add an entry for a new pair.
export const withoutContractTest = new Map([
  [
    "apps/web/src/shared/modules/discovery/repos/lote",
    "https://github.com/prumod/prumod/issues/402",
  ],
  [
    "apps/web/src/shared/modules/discovery/repos/recolha",
    "https://github.com/prumod/prumod/issues/402",
  ],
]);

export const vitestConfigs = [
  "vitest.config.ts",
  "apps/web/tests/learning/vitest.learning.config.ts",
];

const testFile = /\.(?:test|spec)\.tsx?$/;
const sourceFile = /\.tsx?$/;
const contractFile = /\.repository\.contract\.test\.ts$/;
const repoFolder = /^(.*\/repos\/[^/]+)\//;

const bindingName = (identifier) => identifier.value;

function parse(file, source) {
  try {
    return parseSync(source, {
      syntax: "typescript",
      tsx: file.endsWith(".tsx"),
      target: "es2022",
    }).body;
  } catch (error) {
    throw new Error(`Cannot parse ${file}: ${error.message}`, { cause: error });
  }
}

/** Reads source files, parses each once and resolves relative specifiers among `files`. */
function createProgram(files, read) {
  const known = new Set(files);
  const parsed = new Map();
  const exported = new Map();

  const body = (file) => {
    if (!parsed.has(file)) parsed.set(file, parse(file, read(file)));

    return parsed.get(file);
  };

  const resolveSpecifier = (from, specifier) => {
    if (!specifier.startsWith(".")) return null;
    const base = posix.join(posix.dirname(from), specifier);
    const stem = base.replace(/\.[cm]?jsx?$/, "");

    return (
      [`${stem}.ts`, `${stem}.tsx`, base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(
        (candidate) => known.has(candidate) && sourceFile.test(candidate),
      ) ?? null
    );
  };

  const classesOf = (file) =>
    body(file).flatMap((node) => {
      const declaration = node.type === "ExportDeclaration" ? node.declaration : node;

      return declaration.type === "ClassDeclaration"
        ? [
            {
              name: bindingName(declaration.identifier),
              exported: node.type === "ExportDeclaration",
              implemented: declaration.implements.map(({ expression }) => expression.value),
            },
          ]
        : [];
    });

  const interfacesOf = (file) =>
    body(file).flatMap((node) =>
      node.type === "ExportDeclaration" && node.declaration.type === "TsInterfaceDeclaration"
        ? [bindingName(node.declaration.id)]
        : [],
    );

  /** Maps each name a module exports at runtime to the `file#Class` that defines it. */
  const exportsOf = (file, visiting = new Set()) => {
    if (exported.has(file)) return exported.get(file);

    if (visiting.has(file)) return new Map();
    const next = new Set(visiting).add(file);
    const nodes = body(file);
    const local = new Map(classesOf(file).map(({ name }) => [name, `${file}#${name}`]));
    const result = new Map();

    const originIn = (specifier, name) => {
      const target = resolveSpecifier(file, specifier);

      return target === null ? undefined : exportsOf(target, next).get(name);
    };

    nodes
      .filter((node) => node.type === "ImportDeclaration" && !node.typeOnly)
      .forEach((node) =>
        node.specifiers.forEach((specifier) => {
          const origin =
            specifier.type === "ImportSpecifier" && !specifier.isTypeOnly
              ? originIn(node.source.value, (specifier.imported ?? specifier.local).value)
              : specifier.type === "ImportDefaultSpecifier"
                ? originIn(node.source.value, "default")
                : undefined;

          if (origin !== undefined) local.set(specifier.local.value, origin);
        }),
      );

    nodes.forEach((node) => {
      if (node.type === "ExportDeclaration" && node.declaration.type === "ClassDeclaration") {
        const name = bindingName(node.declaration.identifier);

        result.set(name, `${file}#${name}`);
      } else if (node.type === "ExportDefaultDeclaration" && node.decl.type === "ClassExpression") {
        const name = node.decl.identifier ? bindingName(node.decl.identifier) : "default";

        result.set("default", `${file}#${name}`);
      } else if (node.type === "ExportDefaultExpression" && node.expression.type === "Identifier") {
        const origin = local.get(node.expression.value);

        if (origin !== undefined) result.set("default", origin);
      } else if (node.type === "ExportNamedDeclaration" && !node.typeOnly) {
        node.specifiers
          .filter((specifier) => specifier.type === "ExportSpecifier" && !specifier.isTypeOnly)
          .forEach((specifier) => {
            const origin =
              node.source === null
                ? local.get(specifier.orig.value)
                : originIn(node.source.value, specifier.orig.value);

            if (origin !== undefined) {
              result.set((specifier.exported ?? specifier.orig).value, origin);
            }
          });
      } else if (node.type === "ExportAllDeclaration" && !node.typeOnly) {
        const target = resolveSpecifier(file, node.source.value);

        if (target !== null) {
          exportsOf(target, next).forEach((origin, name) => {
            if (name !== "default") result.set(name, origin);
          });
        }
      }
    });

    if (visiting.size === 0) exported.set(file, result);

    return result;
  };

  /** The `file#Class` origins that a file imports at runtime. */
  const importedAtRuntime = (file) =>
    new Set(
      body(file)
        .filter((node) => node.type === "ImportDeclaration" && !node.typeOnly)
        .flatMap((node) => {
          const target = resolveSpecifier(file, node.source.value);

          if (target === null) return [];
          const exports = exportsOf(target);

          return node.specifiers.flatMap((specifier) => {
            if (specifier.type === "ImportNamespaceSpecifier") return [...exports.values()];

            if (specifier.type === "ImportDefaultSpecifier") return [exports.get("default")];

            return specifier.isTypeOnly
              ? []
              : [exports.get((specifier.imported ?? specifier.local).value)];
          });
        })
        .filter((origin) => origin !== undefined),
    );

  return { classesOf, interfacesOf, importedAtRuntime };
}

/**
 * The ports with both adapters and whether a contract test reaches all of them.
 * `allowed` maps a `repos/<name>` folder to the issue that adds its missing contract test.
 */
export function contractReport({ files, read, allowed = withoutContractTest }) {
  const program = createProgram(files, read);

  const inFolder = Map.groupBy(
    files.filter((file) => sourceFile.test(file) && repoFolder.test(file)),
    (file) => repoFolder.exec(file)[1],
  );

  const ports = [...inFolder].flatMap(([folder, members]) => {
    const sources = members.filter((file) => !testFile.test(file));

    const declared = new Set(
      sources.filter((file) => file.endsWith(".repository.ts")).flatMap(program.interfacesOf),
    );

    const adapters = sources.flatMap((file) =>
      program
        .classesOf(file)
        .flatMap(({ name, implemented }) =>
          implemented
            .filter((port) => declared.has(port) || port.endsWith("Repository"))
            .map((port) => ({ port, name, origin: `${file}#${name}` })),
        ),
    );

    const contracts = members
      .filter((file) => contractFile.test(file))
      .map(program.importedAtRuntime);

    return [...Map.groupBy(adapters, ({ port }) => port)].flatMap(([port, group]) => {
      const spies = group.filter(({ name }) => name.startsWith("InMemory"));
      const drizzles = group.filter(({ name }) => name.startsWith("Drizzle"));

      return spies.length === 0 || drizzles.length === 0
        ? []
        : [
            {
              folder,
              port,
              adapters: [...spies, ...drizzles].map(({ name }) => name),
              covered: contracts.some((imported) =>
                [...spies, ...drizzles].every(({ origin }) => imported.has(origin)),
              ),
            },
          ];
    });
  });

  const gaps = ports.filter(({ covered }) => !covered);
  const gapFolders = new Set(gaps.map(({ folder }) => folder));

  return {
    ports,
    problems: [
      ...gaps.flatMap(({ folder, port, adapters }) =>
        allowed.has(folder)
          ? []
          : [
              `${folder}: port ${port} (${adapters.join(", ")}) needs a *.repository.contract.test.ts that imports every one of those classes at runtime`,
            ],
      ),
      ...[...allowed.keys()].flatMap((folder) =>
        gapFolders.has(folder)
          ? []
          : [
              `${folder}: every port has a contract test now (or the folder is gone); remove it from withoutContractTest in scripts/check-test-guards.mjs`,
            ],
      ),
    ],
  };
}

/** The test files that no Vitest config lists. `listed` holds repo-relative paths. */
export function orphanProblems({ files, listed }) {
  return files
    .filter((file) => testFile.test(file) && !listed.has(file))
    .map((file) => `${file}: no Vitest config lists it (${vitestConfigs.join(", ")})`);
}

function listedByVitest(root, config) {
  return new Promise((done, fail) => {
    const child = spawn(
      process.execPath,
      ["node_modules/vitest/vitest.mjs", "list", "--filesOnly", "--json", "--config", config],
      { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
    );

    const output = [];
    const errors = [];

    child.stdout.on("data", (chunk) => output.push(chunk));
    child.stderr.on("data", (chunk) => errors.push(chunk));
    child.on("error", fail);
    child.on("close", (status) => {
      if (status !== 0) {
        return fail(
          new Error(`vitest list --config ${config} exited ${status}:\n${Buffer.concat(errors)}`),
        );
      }

      const json = Buffer.concat(output).toString();

      done(JSON.parse(json.slice(json.indexOf("["))).map(({ file }) => posix.relative(root, file)));
    });
  });
}

async function main() {
  const root = resolve(import.meta.dirname, "..");

  const git = (...args) =>
    execFileSync("git", args, { cwd: root, maxBuffer: 256 * 1024 * 1024 }).toString();

  const files = git("ls-files", "--cached", "--others", "--exclude-standard", "-z")
    .split("\0")
    .filter((file) => file && existsSync(resolve(root, file)));

  const contracts = contractReport({
    files,
    read: (file) => readFileSync(resolve(root, file), "utf8"),
  });

  const listed = new Set(
    (await Promise.all(vitestConfigs.map((config) => listedByVitest(root, config)))).flat(),
  );

  const orphans = orphanProblems({ files, listed });
  const problems = [...contracts.problems, ...orphans];

  if (problems.length > 0) {
    console.error(`Test guards failed:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
    process.exit(1);
  }

  const enforced = contracts.ports.filter(({ folder }) => !withoutContractTest.has(folder));
  const testFiles = files.filter((file) => testFile.test(file));

  console.log(
    `Test guards passed: ${enforced.length} repository ports with an InMemory and a Drizzle adapter each have a contract test that imports all their adapters at runtime (${withoutContractTest.size} allow-listed folders have none yet: #402); all ${testFiles.length} test files are listed by a Vitest config.`,
  );
}

if (process.argv[1] === import.meta.filename) await main();
