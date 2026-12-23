import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Typical test: the styling rules of CODING_STANDARDS.md («Styling») that a pattern can check.

const source = fileURLToPath(new URL(".", import.meta.url));

/** The web app's files that Git tracks or would add, relative to `apps/web/src/`. */
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "."], {
  cwd: source,
  encoding: "utf8",
})
  .split("\n")
  .filter((file) => file !== "" && existsSync(`${source}${file}`));

const components = files
  .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
  .map((file) => ({ file, text: readFileSync(`${source}${file}`, "utf8") }));

const stylesheet = readFileSync(`${source}style.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const darkVariant = /(?<=["'`\s:])dark:[a-z[-][^\s"'`]*/g;
const bracketFontSize = /(?<=["'`\s:])text-\[[\d.]+(?:px|rem|em)\]/g;

const uses = (pattern: RegExp) =>
  components.flatMap(({ file, text }) =>
    [...text.matchAll(pattern)].map((match) => `${file}: ${match[0]}`),
  );

describe("the styling rules", () => {
  it("keeps every style in style.css, the only stylesheet", () => {
    expect(files.filter((file) => /\.(?:css|scss|sass|less)$/.test(file))).toEqual(["style.css"]);
  });

  it("uses no dark: classes, because the colour tokens switch with the theme", () => {
    expect(uses(darkVariant)).toEqual([]);
  });

  it("takes every font size from the theme: add it to @theme in style.css instead", () => {
    expect(uses(bracketFontSize)).toEqual([]);
  });

  it("imports Tailwind's theme and utilities, not the package that brings its reset", () => {
    expect(stylesheet).toContain('@import "tailwindcss/theme.css" layer(theme);');
    expect(stylesheet).toContain('@import "tailwindcss/utilities.css" layer(utilities);');
    expect(stylesheet).not.toMatch(
      /@import\s+["']tailwindcss(?:\/index\.css|\/preflight\.css)?["']/,
    );
  });

  it("uses no @apply and declares no class selectors", () => {
    expect(stylesheet).not.toContain("@apply");
    expect(stylesheet).not.toMatch(/(?:^|[\s,}>+~])\.[a-zA-Z]/m);
  });
});

describe("the patterns", () => {
  it.each(['"dark:bg-panel"', '"p-1 dark:text-[red]"', '"md:dark:flex"'])("finds %s", (text) => {
    expect(text.match(darkVariant)).toHaveLength(1);
  });

  it.each(['"text-[13px]"', '"m-0 text-[0.8rem]"', "`md:text-[11px]`"])("finds %s", (text) => {
    expect(text.match(bracketFontSize)).toHaveLength(1);
  });

  it.each(['"pl-[34px]"', '"text-[var(--x)]"', '"text-muted"'])("allows %s", (text) => {
    expect(text.match(bracketFontSize)).toBeNull();
  });
});
