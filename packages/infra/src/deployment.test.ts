import { describe, expect, it } from "vitest";
import { roleUrl } from "./deployment";

describe("roleUrl", () => {
  it("keeps the owner URL's host, database and options, and signs in as the role", () => {
    const url = new URL(
      roleUrl(
        "postgresql://neondb_owner:owner-secret@ep-x-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require",
        "cairn_web",
        "0123456789abcdef0123456789abcdef",
      ),
    );

    expect(url.username).toBe("cairn_web");
    expect(url.password).toBe("0123456789abcdef0123456789abcdef");
    expect(url.host).toBe("ep-x-pooler.eu-central-1.aws.neon.tech");
    expect(url.pathname).toBe("/neondb");
    expect(url.searchParams.get("sslmode")).toBe("require");
  });
});
