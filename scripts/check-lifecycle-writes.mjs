import { existsSync, globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseSync } from "@swc/core";

export const lifecycleTables = {
  accessTable: {
    sql: "user_access",
    columns: { status: "status", approved: "approved", administrator: "administrator" },
  },
  assistantUsageTable: {
    sql: "assistant_usage",
    columns: { inFlightUntil: "in_flight_until" },
  },
  assistantStepTable: {
    sql: "assistant_step",
    columns: { confirmation: "confirmation", applying: "applying" },
  },
  recolhaTable: {
    sql: "recolha",
    columns: { lastOutcome: "last_outcome", lastRunAt: "last_run_at", closedAt: "closed_at" },
  },
};

export const allowedWrites = [
  {
    file: "apps/web/src/shared/modules/access/repos/access/DrizzleAccessRepository.server.ts",
    inside: "grantGuestAccess",
    table: "accessTable",
    reason: "A guest sign-in grants the chosen role whatever the guest had before.",
  },
  {
    file: "apps/web/src/shared/modules/discovery/infra/outgoing/seed/insertDiscoveryRows.server.ts",
    inside: "insertDiscoveryRows",
    table: "recolhaTable",
    reason:
      "The fictional seed replaces the rows of its own dates, only in local and demo databases.",
  },
];

const sources = ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"];
const testSide = /(?:^|\/)tests\/|\.(?:spec|test)\.tsx?$/;

const childrenOf = (node) =>
  Object.values(node).flatMap((value) => (Array.isArray(value) ? value : [value]));

const isNode = (value) => value instanceof Object;

const nodesOf = (node) =>
  isNode(node) ? [node, ...childrenOf(node).filter(isNode).flatMap(nodesOf)] : [];

const functionName = (node) => {
  if (node.type === "ClassMethod") return node.key.value;

  if (node.type === "FunctionDeclaration") return node.identifier.value;

  return undefined;
};

const scopedNodesOf = (node, inside) => {
  if (!isNode(node)) return [];
  const scope = functionName(node) ?? inside;

  return [
    { node, inside: scope },
    ...childrenOf(node)
      .filter(isNode)
      .flatMap((child) => scopedNodesOf(child, scope)),
  ];
};

const chainOf = (node) => {
  if (node?.type !== "CallExpression" || node.callee.type !== "MemberExpression") return [];

  return [
    ...chainOf(node.callee.object),
    {
      method: node.callee.property.value,
      argument: node.arguments[0]?.expression,
      object: node.callee.object,
    },
  ];
};

const tableNamed = (node, aliases) => {
  const name = node?.type === "MemberExpression" ? node.property.value : node?.value;
  const table = aliases.get(name) ?? name;

  return Object.hasOwn(lifecycleTables, table) ? table : undefined;
};

const columnsOf = (table) => Object.keys(lifecycleTables[table].columns);

const isColumnOf = (node, table, column, aliases) =>
  node.type === "MemberExpression" &&
  tableNamed(node.object, aliases) === table &&
  node.property.value === column;

const comparesState = (condition, table, aliases) =>
  nodesOf(condition).some((node) =>
    columnsOf(table).some((column) => isColumnOf(node, table, column, aliases)),
  );

const keyOf = (property) => (property.type === "Identifier" ? property.value : property.key?.value);

function writtenBy(values, table) {
  const unknown = columnsOf(table).map((column) => ({ column }));

  if (values?.type !== "ObjectExpression") return unknown;

  return values.properties.flatMap((property) => {
    const key = keyOf(property);

    if (key === undefined) return unknown;

    return columnsOf(table).includes(key) ? [{ column: key, value: property.value }] : [];
  });
}

const comparesInCase = ({ column, value }, table, aliases) => {
  const template = value?.type === "TaggedTemplateExpression" ? value.template : value;

  if (template?.type !== "TemplateLiteral") return false;

  return (
    /\bcase\s+when\b/i.test(template.quasis.map(({ raw }) => raw).join(" ")) &&
    template.expressions.some((node) => isColumnOf(node, table, column, aliases))
  );
};

const propertyOf = (object, name) =>
  object?.type === "ObjectExpression"
    ? object.properties.find((property) => keyOf(property) === name)?.value
    : undefined;

function builderViolation(chain, aliases) {
  const start = chain.find(
    ({ method, argument }) =>
      (method === "update" || method === "insert") && tableNamed(argument, aliases),
  );

  if (!start) return null;
  const table = tableNamed(start.argument, aliases);
  const argumentOf = (name) => chain.find(({ method }) => method === name)?.argument;

  if (start.method === "update") {
    const written = writtenBy(argumentOf("set"), table);
    const guarded = comparesState(argumentOf("where"), table, aliases);

    return written.length === 0 || guarded ? null : { table, written };
  }

  const upsert = argumentOf("onConflictDoUpdate");

  if (!upsert || comparesState(propertyOf(upsert, "setWhere"), table, aliases)) return null;

  const written = writtenBy(propertyOf(upsert, "set"), table).filter(
    (write) => !comparesInCase(write, table, aliases),
  );

  return written.length === 0 ? null : { table, written };
}

const sqlNameOf = (node, aliases) => {
  const table = tableNamed(node, aliases);

  if (table) return lifecycleTables[table].sql;

  if (node.type !== "MemberExpression") return "?";
  const owner = tableNamed(node.object, aliases);

  return lifecycleTables[owner]?.columns[node.property.value] ?? node.property.value;
};

const textOf = (node, aliases) => {
  if (node.type === "StringLiteral") return node.value;

  if (node.type !== "TemplateLiteral" || !node.expressions) return "";

  return node.quasis
    .map(
      ({ raw }, index) =>
        raw + (node.expressions[index] ? sqlNameOf(node.expressions[index], aliases) : ""),
    )
    .join("");
};

const mentions = (text, column) => new RegExp(`\\b${column}\\b`, "i").test(text);

function textViolations(text) {
  return Object.entries(lifecycleTables).flatMap(([table, { sql, columns }]) => {
    const write = new RegExp(
      `\\b(?:update\\s+(?:only\\s+)?|insert\\s+into\\s+)(?:public\\.)?"?${sql}\\b[\\s\\S]*?\\bset\\b([\\s\\S]*)`,
      "i",
    ).exec(text);

    if (!write) return [];
    const [assignments, ...conditions] = write[1].split(/\bwhere\b/i);
    const condition = conditions.join(" ");

    const written = Object.entries(columns).flatMap(([column, name]) =>
      new RegExp(`\\b${name}\\b"?\\s*=`, "i").test(assignments) ? [{ column }] : [],
    );

    const guarded = Object.values(columns).some((name) => mentions(condition, name));

    return written.length === 0 || guarded ? [] : [{ table, written }];
  });
}

export function findViolations(source, file) {
  const tree = parseSync(source, {
    syntax: "typescript",
    tsx: file.endsWith("x"),
    target: "es2022",
  });

  const aliases = new Map(
    nodesOf(tree)
      .filter((node) => node.type === "ImportSpecifier" && node.imported)
      .map((node) => [node.local.value, node.imported.value]),
  );

  const scoped = scopedNodesOf(tree, "the module");

  const innerCalls = new Set(
    scoped.flatMap(({ node }) =>
      chainOf(node)
        .slice(1)
        .map(({ object }) => object),
    ),
  );

  return scoped.flatMap(({ node, inside }) => {
    const built =
      node.type === "CallExpression" && !innerCalls.has(node)
        ? builderViolation(chainOf(node), aliases)
        : null;

    const found = [...(built ? [built] : []), ...textViolations(textOf(node, aliases))];

    return found.map(({ table, written }) => ({
      file,
      inside,
      table,
      columns: written.map(({ column }) => column),
    }));
  });
}

export function checkLifecycleWrites(root) {
  const violations = globSync(sources, { cwd: root })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => !testSide.test(file) && !file.includes("node_modules/"))
    .flatMap((file) => findViolations(readFileSync(resolve(root, file), "utf8"), file));

  const covers = (allowed, violation) =>
    ["file", "inside", "table"].every((key) => allowed[key] === violation[key]);

  return {
    refused: violations.filter(
      (violation) => !allowedWrites.some((allowed) => covers(allowed, violation)),
    ),
    stale: allowedWrites.filter(
      (allowed) =>
        existsSync(resolve(root, allowed.file)) &&
        !violations.some((violation) => covers(allowed, violation)),
    ),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { refused, stale } = checkLifecycleWrites(resolve(process.argv[2] ?? "."));

  refused.forEach(({ file, inside, table, columns }) =>
    console.error(
      `${file}: ${inside} writes ${lifecycleTables[table].sql} (${columns.join(", ")}) without a condition on its current state.`,
    ),
  );
  stale.forEach(({ file, inside }) =>
    console.error(`${file}: the allowed write in ${inside} is gone; remove it from allowedWrites.`),
  );

  if (refused.length + stale.length > 0) {
    console.error(
      "Put the expected current value in .where(...) or onConflictDoUpdate's setWhere. See ARCHITECTURE.md.",
    );
    process.exit(1);
  }

  console.log("Lifecycle columns change only through conditional writes.");
}
