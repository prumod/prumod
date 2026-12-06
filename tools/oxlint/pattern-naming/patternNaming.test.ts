import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pluginDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(pluginDir, "../../..");
const oxlintBin = join(repoRoot, "node_modules/oxlint/bin/oxlint");
const configPath = join(pluginDir, "test-oxlint.config.ts");

function runOxlint(target: string, rule: string) {
  const result = spawnSync(
    process.execPath,
    [oxlintBin, "--config", configPath, "--no-ignore", "-A", "all", "-D", rule, target],
    { cwd: repoRoot, encoding: "utf8" },
  );

  if (result.error) throw result.error;

  return {
    status: result.status,
    output: `${result.stdout}\n${result.stderr}`,
  };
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
  for (const { rule, decision, fixtureDir } of ruleFixtures) {
    describe(rule, () => {
      it("passes on passing fixtures", () => {
        const result = runOxlint(join(pluginDir, "fixtures", fixtureDir, "pass"), rule);

        expect(result.status, result.output).toBe(0);
      });

      it("fails on failing fixtures with the decision number", () => {
        const result = runOxlint(join(pluginDir, "fixtures", fixtureDir, "fail"), rule);

        const [, ruleName] = rule.split("/");

        expect(result.status, result.output).not.toBe(0);
        expect(result.output).toContain(`pattern-naming(${ruleName})`);
        expect(result.output).toContain(decision);
      });
    });
  }
});
