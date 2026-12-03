import { describe, expect, it } from "vitest";
import { companySeedEnvironment, roleUrl } from "./deployment";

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

describe("companySeedEnvironment", () => {
  const company = {
    COMPANY_NAME: "Construções Exemplo, Lda.",
    COMPANY_MORADA: "Rua Exemplo 1, Leiria",
    COMPANY_LOCATION_LABEL: "Leiria",
    COMPANY_LATITUDE: 39.7436,
    COMPANY_LONGITUDE: -8.8071,
  };

  it("passes the company to the seed as text", () => {
    expect(companySeedEnvironment(company)).toEqual({
      ...company,
      COMPANY_LATITUDE: "39.7436",
      COMPANY_LONGITUDE: "-8.8071",
    });
  });

  it.each([
    [{ COMPANY_LATITUDE: 90.5 }, "COMPANY_LATITUDE must be between -90 and 90."],
    [{ COMPANY_LONGITUDE: -180.5 }, "COMPANY_LONGITUDE must be between -180 and 180."],
  ])("stops the deploy when a coordinate is out of range (%j)", (wrong, message) => {
    expect(() => companySeedEnvironment({ ...company, ...wrong })).toThrow(message);
  });
});
