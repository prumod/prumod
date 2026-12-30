import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const modulesDir = fileURLToPath(new URL("../../src/modules/", import.meta.url));

const productionFiles = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "."],
  {
    cwd: modulesDir,
    encoding: "utf8",
  },
)
  .split("\0")
  .filter(
    (file) =>
      file !== "" &&
      /\.tsx?$/.test(file) &&
      !/\.test\.tsx?$/.test(file) &&
      existsSync(`${modulesDir}${file}`),
  )
  .map((file) => ({ file, text: readFileSync(`${modulesDir}${file}`, "utf8") }));

describe("collector coding conventions", () => {
  it("reads process.env only outside modules", () => {
    const violations = productionFiles.flatMap(({ file, text }) =>
      [...text.matchAll(/\bprocess\.env\b/g)].map((match) => `${file}: ${match[0]}`),
    );

    expect(violations).toEqual([]);
  });
});
