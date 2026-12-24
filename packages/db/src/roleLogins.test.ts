import { describe, expect, it } from "vitest";
import { checkedPassword, loginRoles } from "./roleLogins";

const password = "a".repeat(31) + "-0";

describe("checkedPassword", () => {
  it.each([
    "",
    "short",
    "a".repeat(31),
    "a".repeat(129),
    "a".repeat(32) + "'",
    "a".repeat(32) + " ",
  ])("refuses %j without quoting it", (value) => {
    expect(() => checkedPassword("cairn_web", value)).toThrow(
      "The cairn_web password must be 32 to 128 letters, digits or hyphens.",
    );
  });

  it("accepts a long password of letters, digits and hyphens", () => {
    expect(checkedPassword("cairn_collector", password)).toBe(password);
  });
});

describe("loginRoles", () => {
  it("includes the read-only backup role", () => {
    expect(loginRoles).toContain("cairn_backup");
  });
});
