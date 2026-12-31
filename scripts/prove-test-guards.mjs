import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { boundaryProblems, contractReport, orphanProblems } from "./check-test-guards.mjs";
import { boundaryOf } from "./test-boundaries.mjs";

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

refuses(
  "a namespace-qualified implements clause",
  {
    ...base,
    [`${dir}/InMemoryWidgetSpy.ts`]: `import type * as Ports from "./widget.repository.js";\nexport class InMemoryWidgetSpy implements Ports.WidgetRepository {}\n`,
  },
  "qualified",
);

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

accepts("a barrel that is an index.tsx", {
  ...base,
  [`${dir}/barrel/index.tsx`]: `export { InMemoryWidgetSpy } from "../InMemoryWidgetSpy.js";\nexport { DrizzleWidget } from "../DrizzleWidget.js";\n`,
  [`${dir}/widget.repository.contract.test.ts`]: `import { InMemoryWidgetSpy, DrizzleWidget } from "./barrel";\n`,
});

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

function onDisk(sources, run) {
  const root = mkdtempSync(join(tmpdir(), "prove-test-guards-"));

  try {
    Object.entries(sources).forEach(([file, source]) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), source);
    });

    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const usesDatabase = `import { createDb } from "@prumod/db";\nexport const connect = () => createDb();\n`;
const subject = "apps/web/src/proof/subject.test.ts";
const beside = (file) => `apps/web/src/proof/${file}`;

const derives = (name, expected, source, others = {}) =>
  check(name, () =>
    onDisk({ [subject]: source, ...others }, (root) =>
      assert.equal(boundaryOf(root, subject), expected),
    ),
  );

derives(
  "a database import behind two local helpers is integration",
  "integration",
  `import { open } from "./fixtures.js";\nopen();\n`,
  {
    [beside("fixtures.ts")]:
      `import { connect } from "./connection.js";\nexport const open = () => connect();\n`,
    [beside("connection.ts")]: usesDatabase,
  },
);

derives(
  "a database import behind a named re-export is integration",
  "integration",
  `import { connect } from "./barrel.js";\nconnect();\n`,
  {
    [beside("barrel.ts")]: `export { connect } from "./connection.js";\n`,
    [beside("connection.ts")]: usesDatabase,
  },
);

derives(
  "a database import behind a star re-export is integration",
  "integration",
  `import { connect } from "./barrel.js";\nconnect();\n`,
  {
    [beside("barrel.ts")]: `export * from "./connection.js";\n`,
    [beside("connection.ts")]: usesDatabase,
  },
);

derives(
  "a dynamic database import is integration",
  "integration",
  `export const load = () => import("@prumod/db");\n`,
);

derives(
  "type-only imports and re-exports are unit",
  "unit",
  `import type { Database } from "@prumod/db";\nimport { type Pool } from "pg";\nexport type { Row } from "drizzle-orm";\n`,
);

derives(
  "a barrel export that reaches no database leaves the test unit",
  "unit",
  `import { pure } from "./barrel.js";\npure();\n`,
  {
    [beside("barrel.ts")]:
      `export { pure } from "./pure.js";\nexport { connect } from "./connection.js";\n`,
    [beside("pure.ts")]: `export const pure = () => 1;\n`,
    [beside("connection.ts")]: usesDatabase,
  },
);

derives(
  "a test that imports the test application is system",
  "system",
  `import { createTestApplication } from "../../tests/support/testSupport.js";\ncreateTestApplication();\n`,
  { "apps/web/tests/support/testSupport.ts": `export const createTestApplication = () => 1;\n` },
);

check("a folder name alone does not make a test a system test", () =>
  onDisk({ "tests/system/pure.test.ts": "export const one = 1;\n" }, (root) =>
    assert.equal(boundaryOf(root, "tests/system/pure.test.ts"), "unit"),
  ),
);

const placement = (name, configs, expected) =>
  check(name, () =>
    onDisk({ [subject]: usesDatabase }, (root) => {
      const listedByConfig = new Map(
        ["vitest.config.ts", ...configs].map((config) => [config, new Set([subject])]),
      );

      const problems = boundaryProblems({ files: [], listedByConfig, root });

      assert.equal(problems.length, expected, JSON.stringify(problems));
    }),
  );

placement("a test in its derived boundary config alone", ["vitest.integration.config.ts"], 0);

placement("a misplaced test", ["vitest.unit.config.ts"], 1);

placement("a test that no boundary command runs", [], 1);

placement(
  "a test that two boundary commands run",
  ["vitest.unit.config.ts", "vitest.integration.config.ts"],
  1,
);

const propertyPlacement = (name, file, configs, expected) =>
  check(name, () =>
    onDisk({ [file]: "export const one = 1;\n" }, (root) => {
      const listedByConfig = new Map(configs.map((config) => [config, new Set([file])]));
      const problems = boundaryProblems({ files: [], listedByConfig, root });

      assert.equal(problems.length, expected, JSON.stringify(problems));
    }),
  );

const property = "apps/web/src/proof/subject.property.test.ts";
const dbProperty = "apps/web/src/proof/subject.db.property.test.ts";

propertyPlacement(
  "a property test in the properties config alone",
  property,
  ["vitest.properties.config.ts"],
  0,
);

propertyPlacement(
  "a database property test in the database properties config alone",
  dbProperty,
  ["vitest.properties.db.config.ts"],
  0,
);

propertyPlacement(
  "a database property test in the in-memory properties config",
  dbProperty,
  ["vitest.properties.config.ts"],
  1,
);

propertyPlacement(
  "an in-memory property test in the database properties config",
  property,
  ["vitest.properties.db.config.ts"],
  1,
);

propertyPlacement(
  "a property test that the main config runs",
  property,
  ["vitest.properties.config.ts", "vitest.config.ts"],
  1,
);

propertyPlacement(
  "a property test that a boundary command runs",
  property,
  ["vitest.properties.config.ts", "vitest.unit.config.ts"],
  1,
);

propertyPlacement(
  "an example test in the properties config",
  subject,
  ["vitest.config.ts", "vitest.unit.config.ts", "vitest.properties.config.ts"],
  1,
);

propertyPlacement(
  "an example test in the database properties config",
  subject,
  ["vitest.config.ts", "vitest.unit.config.ts", "vitest.properties.db.config.ts"],
  1,
);

check("an unregistered Vitest config of any extension", () => {
  const configs = ["ts", "mts", "mjs", "js", "cjs"].map(
    (extension) => `a/vitest.x.config.${extension}`,
  );

  const problems = boundaryProblems({ files: configs, listedByConfig: new Map(), root: "." });

  assert.deepEqual(
    problems.map((problem) => problem.split(":")[0]),
    configs,
  );
});

if (failures.length > 0) {
  console.error(`Test-guard proofs failed (${failures.length}): ${failures.join("; ")}`);
  process.exit(1);
}

console.log("Test-guard proofs passed.");
