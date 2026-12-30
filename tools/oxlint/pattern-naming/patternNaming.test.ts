import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const pluginDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(pluginDir, "../../..");
const oxlintBin = join(repoRoot, "node_modules/oxlint/bin/oxlint");
const configPath = join(pluginDir, "test-oxlint.config.ts");
const fixturesDir = join(pluginDir, "fixtures");

type OxlintReport = {
  readonly number_of_files: number;
  readonly diagnostics: readonly {
    readonly message: string;
    readonly code: string;
    readonly filename: string;
  }[];
};

function lintFixtures(rules: readonly string[]): OxlintReport {
  const result = spawnSync(
    process.execPath,
    [
      oxlintBin,
      "--config",
      configPath,
      "--no-ignore",
      "--format",
      "json",
      "-A",
      "all",
      ...rules.flatMap((rule) => ["-D", rule]),
      fixturesDir,
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );

  if (result.error) throw result.error;

  expect(result.status, result.stderr).toBe(1);

  return JSON.parse(result.stdout);
}

function fixtureFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

type RuleFixture = {
  readonly rule: string;
  readonly decision: string;
  readonly fixtureDir: string;
};

const ruleFixtures: readonly RuleFixture[] = [
  {
    rule: "pattern-naming/dto-view-model-data-only",
    decision: "Decision 1",
    fixtureDir: "dto-view-model-data-only",
  },
  {
    rule: "pattern-naming/no-presenter",
    decision: "Decision 2",
    fixtureDir: "no-presenter",
  },
  {
    rule: "pattern-naming/controller-server-fn",
    decision: "Decision 3",
    fixtureDir: "controller-server-fn",
  },
  {
    rule: "pattern-naming/no-event-file",
    decision: "Decision 11",
    fixtureDir: "no-event-file",
  },
  {
    rule: "pattern-naming/no-row-or-result-type-suffix",
    decision: "Decision 1, 7",
    fixtureDir: "no-row-or-result-type-suffix",
  },
  {
    rule: "pattern-naming/no-unused-pattern-type-suffix",
    decision: "#339",
    fixtureDir: "no-unused-pattern-type-suffix",
  },
  {
    rule: "pattern-naming/in-memory-spy",
    decision: "Decision 4",
    fixtureDir: "in-memory-spy",
  },
  {
    rule: "pattern-naming/composition-root-only",
    decision: "Decision 5",
    fixtureDir: "composition-root-only",
  },
  {
    rule: "pattern-naming/unit-of-work-file",
    decision: "Decision 6",
    fixtureDir: "unit-of-work-file",
  },
  {
    rule: "pattern-naming/known-file-suffix",
    decision: "Decision 10",
    fixtureDir: "known-file-suffix",
  },
  {
    rule: "pattern-naming/domain-and-pattern-type-names",
    decision: "Decision 12",
    fixtureDir: "domain-and-pattern-type-names",
  },
];

describe("pattern-naming oxlint rules", () => {
  let report: OxlintReport;

  beforeAll(() => {
    report = lintFixtures(ruleFixtures.map(({ rule }) => rule));
  });

  const violationsIn = (target: string, rule: string) =>
    report.diagnostics.filter(
      ({ code, filename }) =>
        code === rule.replace("/", "(") + ")" &&
        !relative(target, join(repoRoot, filename)).startsWith(".."),
    );

  it("lints every fixture", () => {
    expect(report.number_of_files).toBe(fixtureFiles(fixturesDir).length);
    expect(report.diagnostics.filter(({ filename }) => /[/\\]pass[/\\]/.test(filename))).toEqual(
      [],
    );
  });

  for (const { rule, decision, fixtureDir } of ruleFixtures) {
    describe(rule, () => {
      it("passes on passing fixtures", () => {
        const passDir = join(fixturesDir, fixtureDir, "pass");

        expect(fixtureFiles(passDir)).not.toEqual([]);
        expect(violationsIn(passDir, rule)).toEqual([]);
      });

      const failDir = join(fixturesDir, fixtureDir, "fail");

      for (const file of fixtureFiles(failDir)) {
        it(`fails on failing fixture ${relative(failDir, file)} with the decision number, for one violation`, () => {
          const violations = violationsIn(file, rule);

          expect(violations).toHaveLength(1);
          expect(violations[0]?.message).toContain(decision);
        });
      }
    });
  }
});
