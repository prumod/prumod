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

const accepts = (name, sources, allowed) => {
  const { problems } = report(sources, allowed);

  assert.deepEqual(problems, [], `${name}: expected no problem`);
  console.log(`ok   ${name}`);
};

const refuses = (name, sources, fragment, allowed) => {
  const { problems } = report(sources, allowed);

  assert.ok(
    problems.some((problem) => problem.includes(fragment)),
    `${name}: expected a problem containing «${fragment}», got ${JSON.stringify(problems)}`,
  );
  console.log(`ok   ${name}`);
};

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

accepts("default exports imported by default", {
  ...base,
  [`${dir}/InMemoryWidgetSpy.ts`]: `import type { WidgetRepository } from "./widget.repository.js";\nexport default class InMemoryWidgetSpy implements WidgetRepository {}\n`,
  [`${dir}/DrizzleWidget.ts`]: `import type { WidgetRepository } from "./widget.repository.js";\nclass DrizzleWidget implements WidgetRepository {}\nexport default DrizzleWidget;\n`,
  [`${dir}/widget.repository.contract.test.ts`]: `import Spy from "./InMemoryWidgetSpy.js";\nimport Sql from "./DrizzleWidget.js";\n`,
});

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

// The allow-list.
accepts("an allow-listed folder with a gap", base, new Map([[dir, "issue"]]));

refuses(
  "an allow-list entry that no longer has a gap",
  contract(both),
  "remove it from withoutContractTest",
  new Map([[dir, "issue"]]),
);

refuses(
  "an allow-list entry for a folder that is gone",
  {},
  "remove it from withoutContractTest",
  new Map([[dir, "issue"]]),
);

// Orphan test files.
const files = ["a/x.test.ts", "a/y.spec.tsx", "a/z.test.tsx", "a/helper.ts", "a/x.test.ts.snap"];

assert.deepEqual(orphanProblems({ files, listed: new Set(files) }), []);

assert.deepEqual(
  orphanProblems({ files, listed: new Set(["a/x.test.ts"]) }).map(
    (problem) => problem.split(":")[0],
  ),
  ["a/y.spec.tsx", "a/z.test.tsx"],
);

console.log("ok   orphan test files");

console.log("Test-guard proofs passed.");
