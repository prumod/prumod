import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix, resolve } from "node:path";
import { parseSync } from "@swc/core";

// Two guards on the test suite itself (retrospective of spec #337). Both read the working tree
// (tracked files plus new files that are not ignored), so a file you have not yet staged counts.
// `scripts/prove-test-guards.mjs` proves the rules on in-memory fixtures.
//
// 1. Every repository port with both adapters has a shared contract test (TESTING.md). The guard
//    fails closed on the repository conventions instead of supporting every syntax form. Under every
//    `repos/<name>/` folder, at any depth, each class with an `implements` clause (non-test files)
//    must be a named exported class declaration (`export class X implements Port`) that implements at
//    least one port by its own name: an interface exported by a `*.repository.ts` file of that
//    folder, imported without an alias straight from that file. A default export, a class
//    expression, a class exported later, a nested class, a qualified `Ports.X`, an alias, an
//    interface that extends a port or a port imported through a barrel is reported with the file,
//    never skipped. Other interfaces next to the port (`implements Port, Restorable`) are fine.
//    Ports are told apart by their declaration (file plus name). `InMemory*` classes are in-memory
//    spies and `Drizzle*` classes are Drizzle repositories. A port with at least one of each needs
//    one `*.repository.contract.test.ts` in that folder whose runtime imports (named or namespace;
//    not `import type`, not comments) reach every one of its adapters. A re-export through a barrel
//    counts when it resolves to the adapter's class. A mapper that implements no port is not an
//    adapter. Only relative specifiers resolve.
// 2. No orphan test files: every `*.test.ts(x)` / `*.spec.ts(x)` is listed by Vitest, through the
//    root `vitest.config.ts` or the learning config. Vitest's own listing decides, so there is no
//    second list of globs. Playwright discovers only the specs that playwright-bdd generates into the
//    untracked `.features-gen`, so it claims no source file.

// Ports that lack a contract test today, keyed `<repos folder>#<port interface name>`. Each entry
// names the issue that adds it; remove the entry in the pull request that adds the test. Any other
// uncovered port, even in the same folder, fails. Never add an entry for a new port.
export const withoutContractTest = new Map([
  [
    "apps/web/src/shared/modules/discovery/repos/lote#LoteRepository",
    "https://github.com/prumod/prumod/issues/402",
  ],
  [
    "apps/web/src/shared/modules/discovery/repos/recolha#RecolhaRepository",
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
      [
        `${stem}.ts`,
        `${stem}.tsx`,
        base,
        `${base}.ts`,
        `${base}.tsx`,
        `${base}/index.ts`,
        `${base}/index.tsx`,
      ].find((candidate) => known.has(candidate) && sourceFile.test(candidate)) ?? null
    );
  };

  /** The classes declared at the top level of a file, exported or not. */
  const classesOf = (file) =>
    body(file).flatMap((node) => {
      const declaration = node.type === "ExportDeclaration" ? node.declaration : node;

      return declaration.type === "ClassDeclaration" ? [bindingName(declaration.identifier)] : [];
    });

  /** The interfaces a file exports, with the names they extend. */
  const interfacesOf = (file) =>
    body(file).flatMap((node) =>
      node.type === "ExportDeclaration" && node.declaration.type === "TsInterfaceDeclaration"
        ? [
            {
              name: bindingName(node.declaration.id),
              extended: node.declaration.extends.flatMap(({ expression }) =>
                expression.type === "Identifier" ? [expression.value] : [],
              ),
            },
          ]
        : [],
    );

  /**
   * The adapters of a file and the conventions it breaks. `ports` maps the files of the folder's
   * `*.repository.ts` to the interface names they export. Every class with an `implements` clause,
   * wherever it sits, must be a named exported class declaration that implements a port.
   */
  const adaptersOf = (file, ports) => {
    const nodes = body(file);

    const valid = new Set(
      nodes.flatMap((node) =>
        node.type === "ExportDeclaration" && node.declaration.type === "ClassDeclaration"
          ? [node.declaration]
          : [],
      ),
    );

    const imports = new Map(
      nodes
        .filter((node) => node.type === "ImportDeclaration")
        .flatMap((node) =>
          node.specifiers
            .filter((specifier) => specifier.type === "ImportSpecifier")
            .map((specifier) => [
              specifier.local.value,
              {
                source: node.source.value,
                imported: (specifier.imported ?? specifier.local).value,
              },
            ]),
        ),
    );

    const portOf = (expression) => {
      const binding = expression.type === "Identifier" ? imports.get(expression.value) : undefined;
      const target = binding === undefined ? null : resolveSpecifier(file, binding.source);

      return binding !== undefined && target !== null && ports.get(target)?.has(binding.imported)
        ? { port: `${target}#${binding.imported}`, aliased: binding.imported !== expression.value }
        : null;
    };

    return implementingClasses(nodes).reduce(
      (result, node) => {
        const name = node.identifier ? bindingName(node.identifier) : "(anonymous)";
        const where = `${file}: class ${name}`;
        const expressions = node.implements.map(({ expression }) => expression);
        const found = expressions.flatMap((expression) => portOf(expression) ?? []);

        if (!valid.has(node)) {
          result.violations.push(
            `${where} has an implements clause but is not a named exported class declaration; under repos/ write \`export class Name implements Port\``,
          );
        } else if (expressions.some(({ type }) => type !== "Identifier")) {
          result.violations.push(
            `${where} implements a qualified name; import the port by its own name, as in \`import type { WidgetRepository } from "./widget.repository.js"\``,
          );
        } else if (found.some(({ aliased }) => aliased)) {
          result.violations.push(
            `${where} implements a port through an alias; import the port by its own interface name`,
          );
        } else if (found.length === 0) {
          result.violations.push(
            `${where} implements no port; implement an interface that a *.repository.ts of this folder exports, imported by its own name straight from that file`,
          );
        } else {
          found.forEach(({ port }) =>
            result.adapters.push({ name, port, origin: `${file}#${name}` }),
          );
        }

        return result;
      },
      { adapters: [], violations: [] },
    );
  };

  /** Maps each name a module exports at runtime to the `file#Class` that defines it. */
  const exportsOf = (file, visiting = new Set()) => {
    if (exported.has(file)) return exported.get(file);

    if (visiting.has(file)) return new Map();
    const next = new Set(visiting).add(file);
    const nodes = body(file);
    const local = new Map(classesOf(file).map((name) => [name, `${file}#${name}`]));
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
              : undefined;

          if (origin !== undefined) local.set(specifier.local.value, origin);
        }),
      );

    nodes.forEach((node) => {
      if (node.type === "ExportDeclaration" && node.declaration.type === "ClassDeclaration") {
        const name = bindingName(node.declaration.identifier);

        result.set(name, `${file}#${name}`);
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
          exportsOf(target, next).forEach((origin, name) => result.set(name, origin));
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

            return specifier.type === "ImportSpecifier" && !specifier.isTypeOnly
              ? [exports.get((specifier.imported ?? specifier.local).value)]
              : [];
          });
        })
        .filter((origin) => origin !== undefined),
    );

  return { interfacesOf, adaptersOf, importedAtRuntime };
}

/** Every class with an `implements` clause in a syntax tree, wherever it is nested. */
function implementingClasses(tree) {
  if (Array.isArray(tree)) return tree.flatMap(implementingClasses);

  if (!(tree instanceof Object)) return [];

  const nested = Object.values(tree).flatMap(implementingClasses);

  return (tree.type === "ClassDeclaration" || tree.type === "ClassExpression") &&
    tree.implements.length > 0
    ? [tree, ...nested]
    : nested;
}

/**
 * The ports with both adapters, whether a contract test reaches all of them, and the conventions
 * that the repos/ classes break. `allowed` maps `<repos folder>#<port name>` to the issue that adds
 * the port's missing contract test.
 */
export function contractReport({ files, read, allowed = withoutContractTest }) {
  const program = createProgram(files, read);

  const inFolder = Map.groupBy(
    files.filter((file) => sourceFile.test(file) && repoFolder.test(file)),
    (file) => repoFolder.exec(file)[1],
  );

  const analysed = [...inFolder].map(([folder, members]) => {
    const sources = members.filter((file) => !testFile.test(file));
    const repositoryFiles = sources.filter((file) => file.endsWith(".repository.ts"));
    const interfaces = repositoryFiles.map((file) => [file, program.interfacesOf(file)]);

    const ports = new Map(
      interfaces.map(([file, list]) => [file, new Set(list.map(({ name }) => name))]),
    );

    const known = new Set(interfaces.flatMap(([, list]) => list.map(({ name }) => name)));

    const extending = interfaces.flatMap(([file, list]) =>
      list.flatMap(({ name, extended }) =>
        extended.flatMap((parent) =>
          known.has(parent)
            ? [
                `${file}: port ${name} extends port ${parent}; declare each port on its own so that its adapters are paired by one interface`,
              ]
            : [],
        ),
      ),
    );

    const classes = sources.map((file) => program.adaptersOf(file, ports));
    const adapters = classes.flatMap((found) => found.adapters);

    const contracts = members
      .filter((file) => contractFile.test(file))
      .map(program.importedAtRuntime);

    const pairs = [...Map.groupBy(adapters, ({ port }) => port)].flatMap(([port, group]) => {
      const spies = group.filter(({ name }) => name.startsWith("InMemory"));
      const drizzles = group.filter(({ name }) => name.startsWith("Drizzle"));

      return spies.length === 0 || drizzles.length === 0
        ? []
        : [
            {
              folder,
              port,
              name: port.slice(port.indexOf("#") + 1),
              adapters: [...spies, ...drizzles].map(({ name }) => name),
              covered: contracts.some((imported) =>
                [...spies, ...drizzles].every(({ origin }) => imported.has(origin)),
              ),
            },
          ];
    });

    return { pairs, violations: [...extending, ...classes.flatMap((found) => found.violations)] };
  });

  const ports = analysed.flatMap(({ pairs }) => pairs);
  const gaps = ports.filter(({ covered }) => !covered);
  const keyOf = ({ folder, name }) => `${folder}#${name}`;
  const gapKeys = new Set(gaps.map(keyOf));

  return {
    ports,
    excepted: gaps.flatMap((gap) => (allowed.has(keyOf(gap)) ? [keyOf(gap)] : [])),
    problems: [
      ...analysed.flatMap(({ violations }) => violations),
      ...gaps.flatMap((gap) =>
        allowed.has(keyOf(gap))
          ? []
          : [
              `${gap.folder}: port ${gap.name} [${gap.port.slice(0, gap.port.indexOf("#"))}] (${gap.adapters.join(", ")}) needs a *.repository.contract.test.ts that imports every one of those classes at runtime`,
            ],
      ),
      ...[...allowed.keys()].flatMap((key) =>
        gapKeys.has(key)
          ? []
          : [
              `${key}: this port has a contract test now (or is gone); remove it from withoutContractTest in scripts/check-test-guards.mjs`,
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

  const covered = contracts.ports.filter(({ covered: reached }) => reached);
  const testFiles = files.filter((file) => testFile.test(file));

  console.log(
    `Test guards passed: ${covered.length} repository ports with an InMemory and a Drizzle adapter each have a contract test that imports all their adapters at runtime; excepted without one (${contracts.excepted.length}): ${contracts.excepted.join(", ")}; every class with an implements clause under repos/ is a named exported class that implements a port; all ${testFiles.length} test files are listed by a Vitest config.`,
  );
}

if (process.argv[1] === import.meta.filename) await main();
