import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const migrationsDirectory = "packages/db/migrations/";

export const guardedPaths = [
  "packages/infra/alchemy.run.ts",
  "apps/backup/src/manifest.ts",
  "apps/backup/src/restoreCheck.ts",
  "apps/backup/src/rowCounts.ts",
  "apps/backup/store.sh",
  ".github/workflows/daily-backup.yml",
  "scripts/check-irreversible-changes.mjs",
  ".github/workflows/irreversible-changes.yml",
];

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

const executableStatement = /^\s*(?:DO|CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE))\b/i;
const dataStatement = /^\s*(?:COMMENT\s+ON|INSERT\s+INTO|CREATE\s+TABLE|ALTER\s+TABLE)\b/i;
const identifierCharacter = /[A-Za-z0-9_$\u0080-\uffff]/;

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
  const blankText = (from, to) => blank(masked, from, to, "_");

  const closing = (from, close) => {
    const end = sql.indexOf(close, from);

    return end === -1 ? sql.length : end + close.length;
  };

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
      executableTags.pop();
      end = i + dollar.length;
    } else if (dollar !== undefined) {
      const statement = masked.slice(statementStart, i).join("");

      end = i + dollar.length;

      if (executableStatement.test(statement)) {
        executableTags.push(dollar);
      } else {
        end = closing(i + dollar.length, dollar);
        blankText(i + dollar.length, end - dollar.length);

        if (!dataStatement.test(statement)) opaque.push(i);
      }
    } else if (executableTags.length > 0 && startsWord(i, "EXECUTE")) {
      opaque.push(i);
      end = i + "EXECUTE".length;
    } else if (sql[i] === ";") {
      statementStart = i + 1;
    }

    i = end;
  }

  return { code: code.join(""), masked: masked.join(""), opaque };
}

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

export function findGuardedPaths(paths) {
  return paths.filter((path) => guardedPaths.includes(path));
}

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

const isMigration = (path) => path.startsWith(migrationsDirectory) && path.endsWith(".sql");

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
      .filter(([status, path]) => status !== "A" && isMigration(path))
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
