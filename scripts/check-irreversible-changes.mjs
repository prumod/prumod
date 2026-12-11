// The `irreversible-changes` check (docs/agents/checks.md, «Irreversible changes»).
//
//   node scripts/check-irreversible-changes.mjs <base> [<head>] [--reviewed]
//
// Lists what a pull request changes between <base> and <head> (default HEAD) that cannot be undone from
// the repository: destructive SQL in a migration the pull request adds, and the files that keep the
// production database and its backup safe. It exits 1 and names each finding, unless --reviewed says the
// pull request carries the label `irreversible-reviewed`; it then names them and exits 0. Exit 2 means the
// check itself could not run (a bad ref), never a pass.

import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const migrationsDirectory = "packages/db/migrations/";

// The backup's pruning and count guards: `countsDropped` (manifest.ts) and the restore check that applies
// it (restoreCheck.ts) with the row counts (collectionCounts.ts). The workflow is the publish-then-prune
// order, and where pruning will live, since it is not built yet. The last two are this gate itself.
export const guardedPaths = [
  "packages/infra/alchemy.run.ts",
  "apps/backup/src/manifest.ts",
  "apps/backup/src/restoreCheck.ts",
  "apps/backup/src/collectionCounts.ts",
  "apps/backup/workflow/daily-backup.yml",
  "scripts/check-irreversible-changes.mjs",
  ".github/workflows/irreversible-changes.yml",
];

// Each pattern runs on one statement with comments, string literals and quoted names blanked, so a word
// in a default value or in a table called "drop" does not match. `ON DELETE` is a foreign key's action,
// and `GRANT ... DELETE` a privilege: only `DELETE FROM` removes rows. `ALTER TYPE ... ADD VALUE` only
// adds an enum value.
const destructive = [
  ["DROP", /\bDROP\b/i],
  ["RENAME", /\bRENAME\b/i],
  ["ALTER TYPE", /\bALTER\s+(?:COLUMN\s+)?\S+\s+(?:SET\s+DATA\s+)?TYPE\b/i],
  ["ALTER TYPE", /\bALTER\s+TYPE\b(?![^;]*\bADD\s+VALUE\b)/i],
  ["SET NOT NULL", /\bSET\s+NOT\s+NULL\b/i],
  ["DELETE", /\bDELETE\s+FROM\b/i],
  ["TRUNCATE", /\bTRUNCATE\b/i],
];

/**
 * Reads the SQL once and returns two strings of its own length: `code` without comments, and `masked`
 * also without the text of string literals and quoted names, which keep their quotes. Comments become
 * spaces and quoted text becomes `_`, so an index in one is the same place in the other.
 */
function scan(sql) {
  const code = [...sql];
  const masked = [...sql];

  const blank = (target, from, to, fill) => {
    for (let i = from; i < to; i += 1) if (sql[i] !== "\n") target[i] = fill;
  };

  const blankComment = (from, to) => (blank(code, from, to, " "), blank(masked, from, to, " "));
  // `_` keeps a quoted name one token for the patterns, and is no keyword.
  const blankText = (from, to) => blank(masked, from, to, "_");

  const closing = (from, close) => {
    const end = sql.indexOf(close, from);

    return end === -1 ? sql.length : end + close.length;
  };

  // A quoted run ends at the first closing quote that is not doubled ('it''s').
  const quoted = (from, quote) => {
    for (let i = from + 1; i < sql.length; i += 1) {
      if (sql[i] !== quote) continue;

      if (sql[i + 1] !== quote) return i + 1;
      i += 1;
    }

    return sql.length;
  };

  for (let i = 0; i < sql.length;) {
    const rest = sql.slice(i, i + 2);
    const dollar = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 64))?.[0];
    let end = i + 1;

    if (rest === "--") {
      end = sql.indexOf("\n", i);
      end = end === -1 ? sql.length : end;
      blankComment(i, end);
    } else if (rest === "/*") {
      // PostgreSQL block comments nest.
      let depth = 0;

      end = i;

      do {
        const opens = sql.startsWith("/*", end);
        const closes = sql.startsWith("*/", end);

        if (opens) depth += 1;

        if (closes) depth -= 1;

        end += opens || closes ? 2 : 1;
      } while (depth > 0 && end < sql.length);

      blankComment(i, end);
    } else if (sql[i] === "'" || sql[i] === '"') {
      end = quoted(i, sql[i]);
      blankText(i + 1, end - 1);
    } else if (dollar !== undefined) {
      end = closing(i + dollar.length, dollar);
      blankText(i + dollar.length, end - dollar.length);
    }

    i = end;
  }

  return { code: code.join(""), masked: masked.join("") };
}

/** Each destructive statement of the SQL, with the kind that matched: `{ kind, statement }[]`. */
export function findDestructiveSql(sql) {
  const { code, masked } = scan(sql);
  const starts = [-1, ...[...masked].flatMap((char, index) => (char === ";" ? [index] : []))];

  return starts
    .flatMap((start, index) => {
      const end = starts[index + 1] ?? masked.length;
      const text = masked.slice(start + 1, end);

      const statement = code
        .slice(start + 1, end)
        .replace(/\s+/g, " ")
        .trim();

      return destructive.flatMap(([kind, pattern]) =>
        pattern.test(text) ? [{ kind, statement }] : [],
      );
    })
    .filter(
      ({ kind, statement }, index, all) =>
        all.findIndex((other) => other.kind === kind && other.statement === statement) === index,
    );
}

/** The changed paths that are guarded. */
export function findGuardedPaths(paths) {
  return paths.filter((path) => guardedPaths.includes(path));
}

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

/** Paths changed between base and head, with the migration files added, as `{ changed, added }`. */
function changesOf(base, head) {
  const entries = git("diff", "--name-status", "--no-renames", "-z", `${base}...${head}`)
    .split("\0")
    .filter(Boolean);

  const pairs = entries.flatMap((_, index) =>
    index % 2 === 0 ? [[entries[index], entries[index + 1]]] : [],
  );

  return {
    changed: pairs.map(([, path]) => path),
    added: pairs
      .filter(
        ([status, path]) =>
          status === "A" && path.startsWith(migrationsDirectory) && path.endsWith(".sql"),
      )
      .map(([, path]) => path),
  };
}

function main(args) {
  const reviewed = args.includes("--reviewed");
  const [base, head = "HEAD"] = args.filter((arg) => arg !== "--reviewed");

  if (base === undefined) {
    console.error(
      "Usage: node scripts/check-irreversible-changes.mjs <base> [<head>] [--reviewed]",
    );

    return 2;
  }

  let changes;

  try {
    changes = changesOf(base, head);
  } catch (error) {
    console.error(
      `Cannot diff ${base}...${head}: ${(error.stderr?.toString() || error.message).split("\n")[0]}`,
    );

    return 2;
  }

  const sqlFindings = changes.added.flatMap((file) =>
    findDestructiveSql(git("show", `${head}:${file}`)).map(
      ({ kind, statement }) => `${file}: ${kind}: ${statement}`,
    ),
  );

  const pathFindings = findGuardedPaths(changes.changed).map(
    (path) => `${path}: changed; it guards the database or its backup`,
  );

  const findings = [...sqlFindings, ...pathFindings];

  if (findings.length === 0) {
    console.log(
      "No irreversible change: no destructive SQL in an added migration and no guarded file changed.",
    );

    return 0;
  }

  console.log(`Irreversible changes (${findings.length}):`);
  findings.forEach((finding) => console.log(`- ${finding}`));

  if (reviewed) {
    console.log(
      "The pull request has the label irreversible-reviewed; the findings above were reviewed.",
    );

    return 0;
  }

  console.log(
    "Needs the «Revisão irreversível» (docs/agents/checks.md, «Irreversible changes») and the label irreversible-reviewed.",
  );

  return 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
