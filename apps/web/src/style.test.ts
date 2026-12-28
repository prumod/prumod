import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = fileURLToPath(new URL(".", import.meta.url));

const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "."],
  {
    cwd: source,
    encoding: "utf8",
  },
)
  .split("\0")
  .filter((file) => file !== "" && existsSync(`${source}${file}`));

const code = files
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(`${source}${file}`, "utf8") }));

const stylesheet = readFileSync(`${source}style.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const darkVariant = /(?<=["'`\s:!])dark:[a-z![-][^\s"'`]*/g;

const bracketFontSize =
  /(?<=["'`\s:!])text-\[(?:length:|(?:calc|clamp|max|min)\(|[\d.]+(?:%|[a-z]+\]))[^\s"'`]*/g;

const classSelector = /\.-?[_a-zA-Z]/;
const withoutStrings = (css: string) => css.replace(/"[^"]*"|'[^']*'/g, "");

const uses = (pattern: RegExp) =>
  code.flatMap(({ file, text }) =>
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
    expect(withoutStrings(stylesheet)).not.toMatch(classSelector);
  });

  it("installs no class-merging library", () => {
    const forbidden = ["clsx", "classnames", "tailwind-merge"];

    const manifests = [
      new URL("../package.json", import.meta.url),
      new URL("../../../package.json", import.meta.url),
    ].map((url) => JSON.parse(readFileSync(fileURLToPath(url), "utf8")));

    const installed = manifests.flatMap((manifest) => [
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {}),
    ]);

    expect(installed.filter((name) => forbidden.includes(name))).toEqual([]);
  });
});

describe("the patterns", () => {
  it.each([
    '"dark:bg-panel"',
    '"p-1 dark:text-[red]"',
    '"md:dark:flex"',
    '"dark:!flex"',
    '"!dark:flex"',
  ])("finds %s", (text) => {
    expect(text.match(darkVariant)).toHaveLength(1);
  });

  it.each([
    '"text-[13px]"',
    '"m-0 text-[0.8rem]"',
    "`md:text-[11px]`",
    '"!text-[13px]"',
    '"text-[10pt]"',
    '"text-[length:13px]"',
    '"text-[clamp(12px,1vw,14px)]"',
  ])("finds %s", (text) => {
    expect(text.match(bracketFontSize)).toHaveLength(1);
  });

  it.each(['"pl-[34px]"', '"text-[var(--x)]"', '"text-muted"'])("allows %s", (text) => {
    expect(text.match(bracketFontSize)).toBeNull();
  });

  it.each([".foo {", "div.foo {", ":root.dark {", ":not(.foo) {", "._foo {"])(
    "finds the class selector in %s",
    (css) => {
      expect(css).toMatch(classSelector);
    },
  );

  it.each(["margin: 0.5rem", "opacity: .5", "a:hover {"])(
    "finds no class selector in %s",
    (css) => {
      expect(css).not.toMatch(classSelector);
    },
  );
});
