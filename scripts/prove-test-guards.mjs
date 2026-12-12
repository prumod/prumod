import assert from "node:assert/strict";
import { contractReport, orphanProblems } from "./check-test-guards.mjs";

// Proves the rules of scripts/check-test-guards.mjs on in-memory fixtures, like
// scripts/prove-boundaries.mjs does for the boundary rules. Each case is a state the guard must
// accept or refuse; nothing touches the disk, Git or Vitest.

const dir = "apps/web/src/proof/repos/widget";
const port = `export interface WidgetRepository { find(): Promise<string> }\n`;

const spy = (name = "InMemoryWidgetSpy", implemented = "WidgetRepository") =>
  `import type { ${implemented} } from "./widget.repository.js";\nexport class ${name} implements ${implemented} {}\n`;

const drizzle = (name = "DrizzleWidget", implemented = "WidgetRepository") =>
  `import type { ${implemented} } from "./widget.repository.js";\nexport class ${name} implements ${implemented} {}\n`;

const base = {
  [`${dir}/widget.repository.ts`]: port,
  [`${dir}/InMemoryWidgetSpy.ts`]: spy(),
  [`${dir}/DrizzleWidget.ts`]: drizzle(),
};

function report(sources, allowed = new Map()) {
  return contractReport({
    files: Object.keys(sources),
    read: (file) => sources[file],
    allowed,
  });
}

const contract = (source, extra = {}) => ({
  ...base,
  ...extra,
  [`${dir}/widget.repository.contract.test.ts`]: source,
});

const failures = [];

/** Runs one case; a failure (including a crash of the guard) is recorded, so one run shows them all. */
const check = (name, run) => {
  try {
    run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`FAIL ${name}: ${String(error.message).split("\n")[0]}`);
  }
};

const accepts = (name, sources, allowed) =>
  check(name, () => assert.deepEqual(report(sources, allowed).problems, [], "expected no problem"));

const refuses = (name, sources, fragment, allowed) =>
  check(name, () => {
    const { problems } = report(sources, allowed);

    assert.ok(
      problems.some((problem) => problem.includes(fragment)),
      `expected a problem containing «${fragment}», got ${JSON.stringify(problems)}`,
    );
  });

const both = `import { InMemoryWidgetSpy } from "./InMemoryWidgetSpy.js";\nimport { DrizzleWidget } from "./DrizzleWidget.js";\n`;

// Finding 1: only runtime imports of the adapters' own classes count.
refuses("no contract test at all", base, "port WidgetRepository");

refuses(
  "type-only imports",
  contract(
    `import type { InMemoryWidgetSpy } from "./InMemoryWidgetSpy";\nimport type { DrizzleWidget } from "./DrizzleWidget";\n`,
  ),
  "port WidgetRepository",
);

refuses(
  "inline type specifiers",
  contract(
    `import { type InMemoryWidgetSpy } from "./InMemoryWidgetSpy.js";\nimport { type DrizzleWidget } from "./DrizzleWidget.js";\n`,
  ),
  "port WidgetRepository",
);

refuses(
  "imports written in comments",
  contract(
    `// import { InMemoryWidgetSpy } from "./InMemoryWidgetSpy.js";\n/* import { DrizzleWidget } from "./DrizzleWidget.js"; */\n`,
  ),
  "port WidgetRepository",
);

refuses(
  "same names from an unrelated module",
  contract(`import { InMemoryWidgetSpy, DrizzleWidget } from "./unrelated.js";\n`, {
    [`${dir}/unrelated.ts`]: `export class InMemoryWidgetSpy {}\nexport class DrizzleWidget {}\n`,
  }),
  "port WidgetRepository",
);

refuses(
  "side-effect imports",
  contract(`import "./InMemoryWidgetSpy.js";\nimport "./DrizzleWidget.js";\n`),
  "port WidgetRepository",
);

refuses(
  "only the spy is imported",
  contract(`import { InMemoryWidgetSpy } from "./InMemoryWidgetSpy.js";\n`),
  "port WidgetRepository",
);

accepts("named imports of both", contract(both));

accepts(
  "an aliased named import",
  contract(
    `import { InMemoryWidgetSpy as Spy } from "./InMemoryWidgetSpy.js";\nimport { DrizzleWidget as Sql } from "./DrizzleWidget.js";\n`,
  ),
);

accepts(
  "a barrel that re-exports by name and by star",
  contract(`import { InMemoryWidgetSpy, DrizzleWidget } from "./widget.js";\n`, {
    [`${dir}/widget.ts`]: `export { InMemoryWidgetSpy } from "./InMemoryWidgetSpy.js";\nexport * from "./DrizzleWidget.js";\n`,
  }),
);

accepts(
  "a barrel that re-exports under another name",
  contract(`import { Spy, Sql } from "./widget.js";\n`, {
    [`${dir}/widget.ts`]: `export { InMemoryWidgetSpy as Spy } from "./InMemoryWidgetSpy.js";\nimport { DrizzleWidget } from "./DrizzleWidget.js";\nexport { DrizzleWidget as Sql };\n`,
  }),
);

refuses(
  "a barrel that re-exports only types",
  contract(`import { InMemoryWidgetSpy, DrizzleWidget } from "./widget.js";\n`, {
    [`${dir}/widget.ts`]: `export type { InMemoryWidgetSpy } from "./InMemoryWidgetSpy.js";\nexport type { DrizzleWidget } from "./DrizzleWidget.js";\n`,
  }),
  "port WidgetRepository",
);

// Finding 2: every adapter of every port must be reached.
const other = {
  [`${dir}/other.repository.ts`]: `export interface OtherRepository { read(): void }\n`,
  [`${dir}/InMemoryOtherSpy.ts`]: spy("InMemoryOtherSpy", "OtherRepository").replace(
    "./widget.repository.js",
    "./other.repository.js",
  ),
  [`${dir}/DrizzleOther.ts`]: drizzle("DrizzleOther", "OtherRepository").replace(
    "./widget.repository.js",
    "./other.repository.js",
  ),
};

refuses("a second port without a contract", contract(both, other), "port OtherRepository");

refuses(
  "adapters of different ports mixed in one contract",
  contract(
    `import { InMemoryWidgetSpy } from "./InMemoryWidgetSpy.js";\nimport { DrizzleOther } from "./DrizzleOther.js";\n`,
    other,
  ),
  "port WidgetRepository",
);

accepts("one contract per port", {
  ...contract(both, other),
  [`${dir}/other.repository.contract.test.ts`]: `import { InMemoryOtherSpy } from "./InMemoryOtherSpy.js";\nimport { DrizzleOther } from "./DrizzleOther.js";\n`,
});

accepts(
  "one contract that covers two ports",
  contract(
    `${both}import { InMemoryOtherSpy } from "./InMemoryOtherSpy.js";\nimport { DrizzleOther } from "./DrizzleOther.js";\n`,
    other,
  ),
);

refuses(
  "a second Drizzle adapter of the same port",
  contract(both, {
    [`${dir}/DrizzleWidgetReplica.ts`]: drizzle("DrizzleWidgetReplica"),
  }),
  "DrizzleWidgetReplica",
);

// Finding 3: legitimate states must pass.
accepts(
  "namespace imports",
  contract(
    `import * as spy from "./InMemoryWidgetSpy.js";\nimport * as sql from "./DrizzleWidget.js";\nvoid spy.InMemoryWidgetSpy;\nvoid sql.DrizzleWidget;\n`,
  ),
);

accepts("a mapper beside a spy is no pair", {
  [`${dir}/widget.repository.ts`]: port,
  [`${dir}/InMemoryWidgetSpy.ts`]: spy(),
  [`${dir}/DrizzleWidgetMapper.ts`]: `export class DrizzleWidgetMapper { map(): void {} }\n`,
});

accepts("a Drizzle adapter with no in-memory one is no pair", {
  [`${dir}/widget.repository.ts`]: port,
  [`${dir}/DrizzleWidget.ts`]: drizzle(),
});

accepts("a test file that only looks like an adapter", {
  ...base,
  ...contract(both),
  [`${dir}/DrizzleWidget.server.test.ts`]: `export class DrizzleWidgetFake implements WidgetRepository {}\n`,
});

// Finding 4: adapters are found by what they are, at any depth and under any file name.
const nested = `${dir}/nested`;

const nestedBase = {
  [`${dir}/widget.repository.ts`]: port,
  [`${nested}/InMemoryWidgetSpy.ts`]: spy().replace(
    "./widget.repository.js",
    "../widget.repository.js",
  ),
  [`${nested}/DrizzleWidget.ts`]: drizzle().replace(
    "./widget.repository.js",
    "../widget.repository.js",
  ),
};

refuses("a pair one level deeper", nestedBase, "port WidgetRepository");

accepts("a pair one level deeper with a contract", {
  ...nestedBase,
  [`${dir}/widget.repository.contract.test.ts`]: `import { InMemoryWidgetSpy } from "./nested/InMemoryWidgetSpy.js";\nimport { DrizzleWidget } from "./nested/DrizzleWidget.js";\n`,
});

refuses(
  "adapters named like the port, with no Spy suffix",
  {
    [`${dir}/widget.repository.ts`]: port,
    [`${dir}/InMemoryWidgetRepository.ts`]: spy("InMemoryWidgetRepository"),
    [`${dir}/DrizzleWidgetRepository.ts`]: drizzle("DrizzleWidgetRepository"),
  },
  "port WidgetRepository",
);

refuses(
  "adapters that implement a port not named …Repository",
  {
    [`${dir}/widget.repository.ts`]: `export interface WidgetStore { find(): void }\n`,
    [`${dir}/InMemoryWidgetSpy.ts`]: spy("InMemoryWidgetSpy", "WidgetStore"),
    [`${dir}/DrizzleWidget.ts`]: drizzle("DrizzleWidget", "WidgetStore"),
  },
  "port WidgetStore",
);

refuses(
  "a class in a file whose name is not the class name",
  {
    [`${dir}/widget.repository.ts`]: port,
    [`${dir}/adapters.ts`]: `import type { WidgetRepository } from "./widget.repository.js";\nexport class InMemoryWidgetSpy implements WidgetRepository {}\nexport class DrizzleWidget implements WidgetRepository {}\n`,
  },
  "port WidgetRepository",
);

accepts("code outside a repos folder is not a repository pair", {
  "apps/web/src/proof/widget.repository.ts": port,
  "apps/web/src/proof/InMemoryWidgetSpy.ts": spy(),
  "apps/web/src/proof/DrizzleWidget.ts": drizzle(),
});

// Re-check finding 1: under repos/, a class with an implements clause fails closed unless it is a
// named exported class declaration.
const convention = "named exported class declaration";
const importsPort = `import type { WidgetRepository } from "./widget.repository.js";\n`;

refuses(
  "a default-exported adapter",
  {
    ...base,
    [`${dir}/InMemoryWidgetSpy.ts`]: `${importsPort}export default class InMemoryWidgetSpy implements WidgetRepository {}\n`,
  },
  convention,
);

refuses(
  "a default-exported anonymous adapter",
  {
    ...base,
    [`${dir}/InMemoryWidgetSpy.ts`]: `${importsPort}export default class implements WidgetRepository {}\n`,
  },
  convention,
);

refuses(
  "an adapter that is a class expression",
  {
    ...base,
    [`${dir}/InMemoryWidgetSpy.ts`]: `${importsPort}export const InMemoryWidgetSpy = class implements WidgetRepository {};\n`,
  },
  convention,
);

refuses(
  "an adapter declared without export and exported later",
  {
    ...base,
    [`${dir}/DrizzleWidget.ts`]: `${importsPort}class DrizzleWidget implements WidgetRepository {}\nexport { DrizzleWidget };\n`,
  },
  convention,
);

refuses(
  "an adapter class nested in a function",
  {
    ...base,
    [`${dir}/DrizzleWidget.ts`]: `${importsPort}export function make() {\n  return class DrizzleWidget implements WidgetRepository {};\n}\n`,
  },
  convention,
);

accepts(
  "a port next to another implemented interface",
  contract(both, {
    [`${dir}/DrizzleWidget.ts`]: `${importsPort}import type { Restorable } from "../../support.js";\nexport class DrizzleWidget implements WidgetRepository, Restorable {}\n`,
  }),
);

// Re-check finding 2: the port is named by its own interface, imported without an alias.
refuses(
  "a port imported under an alias",
  {
    ...base,
    [`${dir}/InMemoryWidgetSpy.ts`]: `import type { WidgetRepository as Port } from "./widget.repository.js";\nexport class InMemoryWidgetSpy implements Port {}\n`,
  },
  "alias",
);

refuses(
  "an interface that extends the port, declared with the port",
  {
    ...base,
    [`${dir}/widget.repository.ts`]: `${port}export interface SpyPort extends WidgetRepository {}\n`,
    [`${dir}/InMemoryWidgetSpy.ts`]: `import type { SpyPort } from "./widget.repository.js";\nexport class InMemoryWidgetSpy implements SpyPort {}\n`,
  },
  "extends",
);

refuses(
  "an interface that extends the port, declared beside the adapter",
  {
    ...base,
    [`${dir}/InMemoryWidgetSpy.ts`]: `${importsPort}interface SpyPort extends WidgetRepository {}\nexport class InMemoryWidgetSpy implements SpyPort {}\n`,
  },
  "implements no port",
);

refuses(
  "a port imported through a barrel",
  {
    ...base,
    [`${dir}/widget.ts`]: `export type { WidgetRepository } from "./widget.repository.js";\n`,
    [`${dir}/InMemoryWidgetSpy.ts`]: `import type { WidgetRepository } from "./widget.js";\nexport class InMemoryWidgetSpy implements WidgetRepository {}\n`,
  },
  "implements no port",
);

// Re-check finding 3: a qualified name is a reported error, not a crash.
refuses(
  "a namespace-qualified implements clause",
  {
    ...base,
    [`${dir}/InMemoryWidgetSpy.ts`]: `import type * as Ports from "./widget.repository.js";\nexport class InMemoryWidgetSpy implements Ports.WidgetRepository {}\n`,
  },
  "qualified",
);

// Re-check finding 4: ports are told apart by their declaration, not their name.
const twoRepositories = {
  [`${dir}/a.repository.ts`]: `export interface Repository { a(): void }\n`,
  [`${dir}/b.repository.ts`]: `export interface Repository { b(): void }\n`,
  [`${dir}/InMemoryA.ts`]: `import type { Repository } from "./a.repository.js";\nexport class InMemoryA implements Repository {}\n`,
  [`${dir}/DrizzleB.ts`]: `import type { Repository } from "./b.repository.js";\nexport class DrizzleB implements Repository {}\n`,
};

check("two ports named alike are not one pair", () =>
  assert.equal(report(twoRepositories).ports.length, 0),
);

accepts("two ports with the same name, each with one adapter kind", twoRepositories);

refuses(
  "two ports with the same name, one of them uncovered",
  {
    ...twoRepositories,
    [`${dir}/InMemoryB.ts`]: `import type { Repository } from "./b.repository.js";\nexport class InMemoryB implements Repository {}\n`,
    [`${dir}/DrizzleA.ts`]: `import type { Repository } from "./a.repository.js";\nexport class DrizzleA implements Repository {}\n`,
    [`${dir}/a.repository.contract.test.ts`]: `import { InMemoryA } from "./InMemoryA.js";\nimport { DrizzleA } from "./DrizzleA.js";\n`,
  },
  "b.repository.ts",
);

// The allow-list names ports, as `<repos folder>#<port>`.
const widgetPort = `${dir}#WidgetRepository`;

accepts("an allow-listed port with a gap", base, new Map([[widgetPort, "issue"]]));

refuses(
  "an allow-list entry that no longer has a gap",
  contract(both),
  "remove it from withoutContractTest",
  new Map([[widgetPort, "issue"]]),
);

refuses(
  "an allow-list entry for a port that is gone",
  {},
  "remove it from withoutContractTest",
  new Map([[widgetPort, "issue"]]),
);

refuses(
  "a new uncovered port in an allow-listed folder",
  { ...base, ...other },
  "port OtherRepository",
  new Map([[widgetPort, "issue"]]),
);

check("the report names the excepted ports", () =>
  assert.deepEqual(report({ ...base, ...other }, new Map([[widgetPort, "issue"]])).excepted, [
    widgetPort,
  ]),
);

// Re-check finding 6: a TSX index barrel resolves like a TS one.
accepts("a barrel that is an index.tsx", {
  ...base,
  [`${dir}/barrel/index.tsx`]: `export { InMemoryWidgetSpy } from "../InMemoryWidgetSpy.js";\nexport { DrizzleWidget } from "../DrizzleWidget.js";\n`,
  [`${dir}/widget.repository.contract.test.ts`]: `import { InMemoryWidgetSpy, DrizzleWidget } from "./barrel";\n`,
});

// Orphan test files.
const files = ["a/x.test.ts", "a/y.spec.tsx", "a/z.test.tsx", "a/helper.ts", "a/x.test.ts.snap"];

check("orphan test files", () => {
  assert.deepEqual(orphanProblems({ files, listed: new Set(files) }), []);

  assert.deepEqual(
    orphanProblems({ files, listed: new Set(["a/x.test.ts"]) }).map(
      (problem) => problem.split(":")[0],
    ),
    ["a/y.spec.tsx", "a/z.test.tsx"],
  );
});

if (failures.length > 0) {
  console.error(`Test-guard proofs failed (${failures.length}): ${failures.join("; ")}`);
  process.exit(1);
}

console.log("Test-guard proofs passed.");
