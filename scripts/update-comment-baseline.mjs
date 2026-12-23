import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

const baselinePath = ".comment-baseline.json";
const ruleCode = "comment-ban(no-comments)";
const recordPrefix = "comment-ban-fingerprint:";
const checkOnly = process.argv.includes("--check");

function currentComments() {
  const result = spawnSync(
    process.execPath,
    [
      "node_modules/oxlint/bin/oxlint",
      "--format",
      "json",
      "-A",
      "all",
      "-D",
      "comment-ban/no-comments",
      ".",
    ],
    {
      encoding: "utf8",
      env: { ...process.env, COMMENT_BAN_RECORD: "1" },
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    },
  );

  if (result.error) throw result.error;
  const output = result.stdout;

  const records = JSON.parse(output).diagnostics.filter(
    (diagnostic) => diagnostic.code === ruleCode && diagnostic.message.startsWith(recordPrefix),
  );

  return records.reduce((files, diagnostic) => {
    const file = relative(process.cwd(), diagnostic.filename).replaceAll("\\", "/");
    const fingerprint = diagnostic.message.slice(recordPrefix.length);
    const counts = files.get(file) ?? new Map();
    counts.set(fingerprint, (counts.get(fingerprint) ?? 0) + 1);
    files.set(file, counts);

    return files;
  }, new Map());
}

function shrink(baseline, current) {
  const files = Object.entries(baseline)
    .map(([file, counts]) => {
      const present = current.get(file) ?? new Map();

      const kept = Object.entries(counts)
        .map(([fingerprint, count]) => [
          fingerprint,
          Math.min(count, present.get(fingerprint) ?? 0),
        ])
        .filter(([, count]) => count > 0)
        .sort(([a], [b]) => a.localeCompare(b));

      return [file, Object.fromEntries(kept)];
    })
    .filter(([, counts]) => Object.keys(counts).length > 0)
    .sort(([a], [b]) => a.localeCompare(b));

  return Object.fromEntries(files);
}

function seed(current) {
  const files = [...current.entries()]
    .map(([file, counts]) => [
      file,
      Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b))),
    ])
    .sort(([a], [b]) => a.localeCompare(b));

  return Object.fromEntries(files);
}

const current = currentComments();
const existing = existsSync(baselinePath) ? readFileSync(baselinePath, "utf8") : undefined;
const next = existing === undefined ? seed(current) : shrink(JSON.parse(existing), current);
const text = `${JSON.stringify(next, null, 2)}\n`;

const total = Object.values(next)
  .flatMap((counts) => Object.values(counts))
  .reduce((sum, count) => sum + count, 0);

if (checkOnly) {
  if (text === existing) {
    console.log(`Comment baseline is tight: ${total} comments allowed.`);
    process.exit(0);
  }

  console.error(
    "The comment baseline lists comments that no longer exist. Run `node scripts/update-comment-baseline.mjs` and commit the result.",
  );
  process.exit(1);
}

writeFileSync(baselinePath, text);

console.log(
  `${existing === undefined ? "Seeded" : "Shrank"} ${baselinePath}: ${total} comments allowed.`,
);
