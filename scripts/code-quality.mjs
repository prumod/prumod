import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import repoLintConfig from "../oxlint.config.ts";

const help = `Usage: bun run code-quality [paths...] [--changed [--base <ref>]] [--top <n>] [--json]

Reports complexity per function, worst first. It measures every function in
the repository with oxlint, then shows the functions under [paths...], or in
the files changed since the merge base with <ref> (default origin/main) and
uncommitted, or everywhere. It never fails on a finding: the numbers flag code
worth a second look; they are not a score to lower.

Metrics:
  complexity  Cyclomatic complexity: 1 plus one per branch (if, ?:, case,
              loop, catch, &&, ||, ??, default parameter). How many paths a
              reader must hold in mind.
  depth       Deepest nesting of blocks (if, loop, switch, try, with) inside
              the function, counted from its body. A nested function starts
              again from 0 and is reported on its own.
  lines       Lines of the function, without blank and comment lines.
  params      Declared parameters.

A star (*) marks a value above the repository's 90th percentile for that
metric, which the header prints: the function is an outlier here.

Options:
  --changed     Report the functions in changed and untracked files.
  --base <ref>  The ref --changed compares with (default origin/main).
  --top <n>     Show the n worst functions (default 20; 0 shows all).
  --json        Print one JSON document on stdout; status goes to stderr.
  --help        Print this text.`;

const metrics = ["complexity", "depth", "lines", "params"];

const rules = {
  complexity: ["warn", { max: 0 }],
  "max-depth": ["warn", { max: 0 }],
  "max-lines-per-function": ["warn", { max: 0, skipBlankLines: true, skipComments: true }],
  "max-params": ["warn", { max: 0 }],
};

const root = resolve(dirname(new URL(import.meta.url).pathname), "..");

function parseOptions() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        base: { type: "string", default: "origin/main" },
        changed: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        top: { type: "string", default: "20" },
      },
    });
  } catch (error) {
    console.error(`${error.message}\n\n${help}`);
    process.exit(2);
  }
}

function lint() {
  const dir = mkdtempSync(join(tmpdir(), "code-quality-"));
  const config = join(dir, ".oxlintrc.json");

  const categories = [
    "correctness",
    "suspicious",
    "pedantic",
    "perf",
    "style",
    "restriction",
    "nursery",
  ];

  writeFileSync(
    config,
    JSON.stringify({
      categories: Object.fromEntries(categories.map((category) => [category, "off"])),
      plugins: ["eslint"],
      rules,
    }),
  );
  const ignores = repoLintConfig.ignorePatterns.flatMap((pattern) => ["--ignore-pattern", pattern]);

  const result = spawnSync(
    join(root, "node_modules/.bin/oxlint"),
    ["-c", config, "--format", "json", ...ignores, "."],
    { cwd: root, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 },
  );

  rmSync(dir, { recursive: true, force: true });

  if (result.status !== 0 || result.error) {
    console.error(`oxlint failed (${result.status ?? result.error}):\n${result.stderr}`);
    process.exit(1);
  }

  return JSON.parse(result.stdout).diagnostics;
}

function spanOf(diagnostic) {
  const { offset, length, line } = diagnostic.labels[0].span;

  return { file: diagnostic.filename, start: offset, end: offset + length, line };
}

// max-params labels only the head of the function, so a function is keyed by its start.
const keyOf = (span) => `${span.file}:${span.start}`;

const valueOf = (diagnostic) =>
  Number(/\((\d+)\)|complexity of (\d+)/.exec(diagnostic.message).slice(1).find(Boolean));

function measure(diagnostics) {
  const byRule = (rule) =>
    diagnostics.filter((diagnostic) => diagnostic.code === `eslint(${rule})`);

  const valuesBySpan = (rule) =>
    new Map(byRule(rule).map((diagnostic) => [keyOf(spanOf(diagnostic)), valueOf(diagnostic)]));

  const lines = valuesBySpan("max-lines-per-function");
  const params = valuesBySpan("max-params");

  const functions = byRule("complexity").map((diagnostic) => {
    const span = spanOf(diagnostic);
    const key = keyOf(span);

    return {
      name: /^(.*) has a complexity/.exec(diagnostic.message)[1],
      file: span.file,
      line: span.line,
      span,
      complexity: valueOf(diagnostic),
      depth: 0,
      lines: lines.get(key) ?? 1,
      params: params.get(key) ?? 0,
    };
  });

  const innermost = (span) =>
    functions
      .filter(
        (candidate) =>
          candidate.file === span.file &&
          candidate.span.start <= span.start &&
          candidate.span.end >= span.end,
      )
      .toSorted((a, b) => a.span.end - a.span.start - (b.span.end - b.span.start))[0];

  for (const diagnostic of byRule("max-depth")) {
    const owner = innermost(spanOf(diagnostic));

    if (owner) owner.depth = Math.max(owner.depth, valueOf(diagnostic));
  }

  return functions.map(({ span: _span, ...rest }) => rest);
}

function percentile90(values) {
  const sorted = values.toSorted((a, b) => a - b);

  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] ?? 0;
}

function changedFiles(base) {
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);

  try {
    const mergeBase = git("merge-base", "HEAD", base)[0];

    return new Set([
      ...git("diff", "--name-only", mergeBase),
      ...git("ls-files", "--others", "--exclude-standard"),
    ]);
  } catch {
    console.error(`Cannot find the merge base with ${base}; fetch it or pass --base <ref>.`);
    process.exit(2);
  }
}

function inScope(values, positionals) {
  if (values.changed) {
    const changed = changedFiles(values.base);

    return (fn) => changed.has(fn.file);
  }

  const prefixes = positionals.map((path) => relative(root, resolve(path)));

  if (prefixes.length === 0) return () => true;

  return (fn) =>
    prefixes.some(
      (prefix) => prefix === "" || fn.file === prefix || fn.file.startsWith(`${prefix}/`),
    );
}

const worstFirst = (a, b) =>
  b.complexity - a.complexity || b.depth - a.depth || b.lines - a.lines || b.params - a.params;

function printTable(shown, baseline, totals) {
  const header = ["complexity", "depth", "lines", "params", "function", "location"];
  const cell = (fn, metric) => `${fn[metric]}${fn[metric] > baseline[metric] ? "*" : " "}`;

  const rows = shown.map((fn) => [
    ...metrics.map((metric) => cell(fn, metric)),
    fn.name,
    `${fn.file}:${fn.line}`,
  ]);

  const widths = header.map((title, column) =>
    Math.max(title.length, ...rows.map((row) => row[column].length)),
  );

  const format = (row) =>
    row
      .map((text, column) =>
        column < metrics.length ? text.padStart(widths[column]) : text.padEnd(widths[column]),
      )
      .join("  ")
      .trimEnd();

  console.log(
    `${totals.inScope} of ${totals.all} functions in scope; showing the ${shown.length} worst.\n` +
      `Repository 90th percentile: ${metrics.map((metric) => `${metric} ${baseline[metric]}`).join(", ")} (* = above it).\n`,
  );
  console.log([format(header), ...rows.map(format)].join("\n"));
}

const { values, positionals } = parseOptions();
const top = Number(values.top);

if (values.help) {
  console.log(help);
  process.exit(0);
}

if (!Number.isInteger(top) || top < 0) {
  console.error(`--top expects a whole number, got ${values.top}.`);
  process.exit(2);
}

const all = measure(lint());

const baseline = Object.fromEntries(
  metrics.map((metric) => [metric, percentile90(all.map((fn) => fn[metric]))]),
);

const scoped = all.filter(inScope(values, positionals)).toSorted(worstFirst);
const shown = top === 0 ? scoped : scoped.slice(0, top);
const totals = { all: all.length, inScope: scoped.length };

if (values.json) {
  console.error(`${totals.inScope} of ${totals.all} functions in scope; showing ${shown.length}.`);
  console.log(JSON.stringify({ baseline, totals, functions: shown }, null, 2));
} else {
  printTable(shown, baseline, totals);
}
