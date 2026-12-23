// The `irreversible-changes` check (docs/agents/checks.md, «Irreversible changes»).
//
//   node scripts/check-irreversible-changes.mjs <base> [<head>] [--label-present]
//
// Lists what a pull request changes between <base> and <head> (default HEAD) that cannot be undone from
// the repository: destructive SQL in a migration the pull request adds, an edit to a migration the base
// already holds, and the files that keep the production database and its backup safe. It exits 1 and
// names each finding, unless --label-present says the pull request carries the label
// `irreversible-reviewed`; it then names them and exits 0. The script only knows that the label is
// there, not that a review of this head happened: the workflow passes the flag only on the `labeled`
// event of that label. Exit 2 means the check itself could not run (a bad
// ref), never a pass.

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

const uninspectable = "uninspectable executable body";

// A dollar-quoted body is read as SQL when the statement runs it, and masked as data when the statement
// only stores it. Any other body is flagged: it may run, and the check cannot tell.
const executableStatement = /^\s*(?:DO|CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE))\b/i;
const dataStatement = /^\s*(?:COMMENT\s+ON|INSERT\s+INTO|CREATE\s+TABLE|ALTER\s+TABLE)\b/i;
const identifierCharacter = /[A-Za-z0-9_$\u0080-\uffff]/;

/**
 * Reads the SQL once and returns `code`, `masked` and `opaque`. `code` and `masked` are strings of the
 * SQL's own length, indexed by UTF-16 unit throughout, so an index in one is the same place in the other
 * and in the SQL. `code` has no comments. `masked` also has no text of string literals, quoted names and
 * data bodies, which keep their quotes. Comments become spaces and quoted text becomes `_`. `opaque`
 * lists where a dollar-quoted body could not be classified.
 */
function scan(sql) {
  const code = sql.split("");
  const masked = sql.split("");
  const opaque = [];
  const executableTags = [];
  let statementStart = 0;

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

  // A quoted run ends at the first closing quote that is not doubled ('it''s'). In an E'' literal a
  // backslash also escapes the next character.
  const quoted = (from, quote, escapes) => {
    for (let i = from + 1; i < sql.length; i += 1) {
      if (escapes && sql[i] === "\\") i += 1;
      else if (sql[i] === quote) {
        if (sql[i + 1] !== quote) return i + 1;

        i += 1;
      }
    }

    return sql.length;
  };

  const escapeLiteral = (at) =>
    sql[at] === "'" &&
    /[eE]/.test(sql[at - 1] ?? "") &&
    !identifierCharacter.test(sql[at - 2] ?? "");

  const startsWord = (at, word) =>
    sql.slice(at, at + word.length).toUpperCase() === word &&
    !identifierCharacter.test(sql[at - 1] ?? "") &&
    !identifierCharacter.test(sql[at + word.length] ?? "");

  for (let i = 0; i < sql.length;) {
    const rest = sql.slice(i, i + 2);

    const dollar =
      sql[i] === "$"
        ? /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64))?.[0]
        : undefined;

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
      end = quoted(i, sql[i], escapeLiteral(i));
      blankText(i + 1, end - 1);
    } else if (dollar !== undefined && executableTags.at(-1) === dollar) {
      // The end of an executable body: what follows it is the statement's own text again.
      executableTags.pop();
      end = i + dollar.length;
    } else if (dollar !== undefined) {
      const statement = masked.slice(statementStart, i).join("");

      end = i + dollar.length;

      if (executableStatement.test(statement)) {
        // Read the body as SQL: its `;` end statements, so the next one starts there.
        executableTags.push(dollar);
      } else {
        end = closing(i + dollar.length, dollar);
        blankText(i + dollar.length, end - dollar.length);

        if (!dataStatement.test(statement)) opaque.push(i);
      }
    } else if (executableTags.length > 0 && startsWord(i, "EXECUTE")) {
      // Dynamic SQL inside a scanned body: whatever it runs is built at run time, so fail closed.
      opaque.push(i);
      end = i + "EXECUTE".length;
    } else if (sql[i] === ";") {
      statementStart = i + 1;
    }

    i = end;
  }

  return { code: code.join(""), masked: masked.join(""), opaque };
}

/** Each destructive statement of the SQL, with the kind that matched: `{ kind, statement }[]`. */
export function findDestructiveSql(sql) {
  const { code, masked, opaque } = scan(sql);
  const starts = [-1, ...masked.split("").flatMap((char, index) => (char === ";" ? [index] : []))];

  return starts
    .flatMap((start, index) => {
      const end = starts[index + 1] ?? masked.length;
      const text = masked.slice(start + 1, end);

      const statement = code
        .slice(start + 1, end)
        .replace(/\s+/g, " ")
        .trim();

      const kinds = destructive.flatMap(([kind, pattern]) => (pattern.test(text) ? [kind] : []));
      const hidden = opaque.some((at) => at > start && at < end) ? [uninspectable] : [];

      return [...kinds, ...hidden].map((kind) => ({ kind, statement }));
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

const isMigration = (path) => path.startsWith(migrationsDirectory) && path.endsWith(".sql");

/**
 * Paths changed between base and head as `{ changed, added, edited }`: `added` are the migration files
 * the pull request adds, `edited` the ones the base already holds that it modifies or deletes.
 */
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
      .filter(([status, path]) => status === "A" && isMigration(path))
      .map(([, path]) => path),
    edited: pairs
      .filter(([status, path]) => (status === "M" || status === "D") && isMigration(path))
      .map(([, path]) => path),
  };
}

function main(args) {
  const labelPresent = args.includes("--label-present");
  const [base, head = "HEAD"] = args.filter((arg) => arg !== "--label-present");

  if (base === undefined) {
    console.error(
      "Usage: node scripts/check-irreversible-changes.mjs <base> [<head>] [--label-present]",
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

  const editFindings = changes.edited.map(
    (path) =>
      `${path}: edits a migration the base already holds; databases that applied it never run the edit`,
  );

  const findings = [...sqlFindings, ...editFindings, ...pathFindings];

  if (findings.length === 0) {
    console.log(
      "No irreversible change: no destructive SQL in an added migration, no existing migration edited and no guarded file changed.",
    );

    return 0;
  }

  console.log(`Irreversible changes (${findings.length}):`);
  findings.forEach((finding) => console.log(`- ${finding}`));

  if (labelPresent) {
    console.log(
      "Passing with the label present: irreversible-reviewed. The check cannot see whether the review of this head happened.",
    );

    return 0;
  }

  console.log(
    "Needs the «Revisão irreversível» of this head (docs/agents/checks.md, «Irreversible changes»). Re-apply the label irreversible-reviewed after reviewing this head.",
  );

  return 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
