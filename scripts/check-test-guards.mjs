import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix, resolve } from "node:path";

// Two guards on the test suite itself (retrospective of spec #337). Both read the working tree
// (tracked files plus new files that are not ignored), so a file you have not yet staged counts.
//
// 1. Every repository pair has a shared contract test (TESTING.md): a folder `repos/<name>/` that
//    holds an `InMemory*Spy*` file and a `Drizzle*` file also holds a `*.repository.contract.test.ts`
//    that imports both classes.
// 2. No orphan test files: every `*.test.ts(x)` / `*.spec.ts(x)` is listed by Vitest, through the
//    root `vitest.config.ts` or the learning config of `bun run test:learning`. Vitest's own listing
//    decides, so there is no second list of globs. Playwright discovers only the specs that
//    playwright-bdd generates into the untracked `.features-gen`, so it claims no source file.

// Pairs that lack a contract test today. Each entry names the issue that adds it; remove the entry
// in the pull request that adds the test. Never add an entry for a new pair.
const withoutContractTest = new Map([
  [
    "apps/web/src/shared/modules/discovery/repos/lote",
    "https://github.com/prumod/prumod/issues/402",
  ],
  [
    "apps/web/src/shared/modules/discovery/repos/recolha",
    "https://github.com/prumod/prumod/issues/402",
  ],
]);

const vitestConfigs = ["vitest.config.ts", "apps/web/tests/learning/vitest.learning.config.ts"];
const testFile = /\.(?:test|spec)\.tsx?$/;
const repoFolder = /^(?:.+\/)?repos\/[^/]+$/;

const root = resolve(import.meta.dirname, "..");

const git = (...args) =>
  execFileSync("git", args, { cwd: root, maxBuffer: 256 * 1024 * 1024 }).toString();

const files = git("ls-files", "--cached", "--others", "--exclude-standard", "-z")
  .split("\0")
  .filter((file) => file && existsSync(resolve(root, file)));

// `DrizzleLoteRepository.server.ts` exports the class `DrizzleLoteRepository`.
const stem = (file) => posix.basename(file).split(".")[0];

function importsClass(source, name) {
  const importDeclaration = /import\s+(?:type\s+)?\{([^}]*)\}\s+from/g;

  return [...source.matchAll(importDeclaration)].some(([, names]) =>
    names.split(",").some((entry) => entry.trim().split(/\s+as\s+/)[0] === name),
  );
}

function pairsWithoutContractTest() {
  const folders = Map.groupBy(
    files.filter((file) => repoFolder.test(posix.dirname(file))),
    (file) => posix.dirname(file),
  );

  return [...folders].flatMap(([folder, members]) => {
    const spies = members.filter((file) => /^InMemory.*Spy/.test(posix.basename(file)));
    const drizzles = members.filter((file) => /^Drizzle(?!.*\.test\.)/.test(posix.basename(file)));
    const contracts = members.filter((file) => file.endsWith(".repository.contract.test.ts"));
    const spyNames = spies.map(stem);
    const drizzleNames = drizzles.map(stem);

    const covered = contracts.some((contract) => {
      const source = readFileSync(resolve(root, contract), "utf8");

      return (
        spyNames.some((name) => importsClass(source, name)) &&
        drizzleNames.some((name) => importsClass(source, name))
      );
    });

    return spies.length === 0 || drizzles.length === 0 || withoutContractTest.has(folder) || covered
      ? []
      : [
          `${folder}: ${spyNames.join(", ")} and ${drizzleNames.join(", ")} need a *.repository.contract.test.ts that imports both`,
        ];
  });
}

const staleAllowances = () =>
  [...withoutContractTest.keys()].flatMap((folder) =>
    files.some(
      (file) => file.startsWith(folder + "/") && file.endsWith(".repository.contract.test.ts"),
    )
      ? [
          `${folder}: has a contract test now; remove it from withoutContractTest in scripts/check-test-guards.mjs`,
        ]
      : [],
  );

function listedByVitest(config) {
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

async function orphanTestFiles() {
  const listed = new Set((await Promise.all(vitestConfigs.map(listedByVitest))).flat());

  return files
    .filter((file) => testFile.test(file) && !listed.has(file))
    .map((file) => `${file}: no Vitest config lists it (${vitestConfigs.join(", ")})`);
}

const problems = [
  ...pairsWithoutContractTest(),
  ...staleAllowances(),
  ...(await orphanTestFiles()),
];

if (problems.length > 0) {
  console.error(`Test guards failed:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  process.exit(1);
}

console.log(
  "Test guards passed: every repository pair has a contract test and no test file is orphaned.",
);
