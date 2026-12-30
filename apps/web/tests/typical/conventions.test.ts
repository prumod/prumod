import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcDir = fileURLToPath(new URL("../../src/", import.meta.url));

const productionFiles = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "."],
  {
    cwd: srcDir,
    encoding: "utf8",
  },
)
  .split("\0")
  .filter(
    (file) =>
      file !== "" &&
      /\.tsx?$/.test(file) &&
      !/\.test\.tsx?$/.test(file) &&
      existsSync(`${srcDir}${file}`),
  )
  .map((file) => ({ file, text: readFileSync(`${srcDir}${file}`, "utf8") }));

const bareStatusPattern = /\bsetResponseStatus\(\s*\d+|\bnew\s+Response\([^)]*\bstatus:\s*\d+/g;
const processEnvPattern = /\bprocess\.env\b/g;

describe("web coding conventions", () => {
  it("uses HttpStatus instead of bare numeric status codes", () => {
    const violations = productionFiles.flatMap(({ file, text }) =>
      [...text.matchAll(bareStatusPattern)].map((match) => `${file}: ${match[0]}`),
    );

    expect(violations).toEqual([]);
  });

  it("reads process.env only outside pages and shared modules", () => {
    const scoped = productionFiles.filter(
      ({ file }) => file.startsWith("pages/") || file.startsWith("shared/modules/"),
    );

    const violations = scoped.flatMap(({ file, text }) =>
      [...text.matchAll(processEnvPattern)].map((match) => `${file}: ${match[0]}`),
    );

    expect(violations).toEqual([]);
  });
});

describe("the convention patterns", () => {
  it.each([
    "setResponseStatus(404)",
    "setResponseStatus( 409 )",
    'new Response("err", { status: 500 })',
  ])("flags %s", (sample) => {
    expect(sample.match(bareStatusPattern)).toHaveLength(1);
  });

  it.each([
    "setResponseStatus(HttpStatus.NotFound)",
    "setResponseStatus(statusOf(e))",
    'new Response("err", { status: HttpStatus.BadRequest })',
  ])("allows %s", (sample) => {
    expect(sample.match(bareStatusPattern)).toBeNull();
  });
});
