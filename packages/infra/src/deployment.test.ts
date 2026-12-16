import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  assistantOriginSettings,
  assistantSettings,
  assistantLoginPassword,
  collectorPassword,
  companySeedEnvironment,
  deploymentConfig,
  fictionalCompany,
  roleUrl,
} from "./deployment";

const revision = "0123456789abcdef0123456789abcdef01234567";

// The stage name alone decides what a stage is; no GitHub variable reaches these settings.
describe("deploymentConfig", () => {
  it("keeps production writable, with Google, the collector and no fictional data", () => {
    expect(deploymentConfig("production", false, revision)).toMatchObject({
      domain: "prumod.eu",
      readOnly: false,
      collector: true,
      fictionalData: false,
      databaseName: undefined,
    });
  });

  it("makes testing read-only and keeps its collector and real data", () => {
    expect(deploymentConfig("testing", false, revision)).toMatchObject({
      domain: "testing.prumod.eu",
      readOnly: true,
      collector: true,
      fictionalData: false,
      databaseName: undefined,
    });
  });

  it("makes demo read-only, with the fictional data and no collector", () => {
    expect(deploymentConfig("demo", false, revision)).toMatchObject({
      domain: "demo.prumod.eu",
      readOnly: true,
      collector: false,
      fictionalData: true,
      databaseName: "prumod_demo",
    });
  });

  it("keeps local development writable", () => {
    expect(deploymentConfig("dev", true)).toMatchObject({ readOnly: false, fictionalData: false });
  });

  it.each(["staging", "Production", "", "__proto__"])("refuses the unknown stage %j", (stage) => {
    expect(() => deploymentConfig(stage, false, revision)).toThrow(
      "Deployment stage must be testing, demo or production",
    );
  });

  it("seeds the demo with a company the seed accepts", () => {
    expect(companySeedEnvironment(fictionalCompany)).toMatchObject({
      COMPANY_LOCATION_LABEL: "Leiria",
    });
  });
});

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

describe("assistantSettings", () => {
  it("leaves out every empty input, as an unset GitHub secret or variable arrives", () => {
    // result verification
    expect(
      assistantSettings({ anthropicApiKey: "", anthropicModel: " ", dailyRequests: "" }),
    ).toEqual({ anthropicApiKey: undefined, anthropicModel: undefined, dailyRequests: undefined });
  });

  it("keeps the inputs that are set", () => {
    // result verification
    expect(
      assistantSettings({
        anthropicApiKey: "test-anthropic-key",
        anthropicModel: "claude-haiku-5-5",
        dailyRequests: "1000",
      }),
    ).toEqual({
      anthropicApiKey: "test-anthropic-key",
      anthropicModel: "claude-haiku-5-5",
      dailyRequests: "1000",
    });
  });

  it.each(["0", "1001", "2.5", "-1", "vinte"])(
    "stops the deploy for the daily request limit %j",
    (dailyRequests) => {
      expect(() =>
        assistantSettings({ anthropicApiKey: "", anthropicModel: "", dailyRequests }),
      ).toThrow("ASSISTANT_DAILY_REQUESTS must be a whole number from 1 to 1000.");
    },
  );
});

describe("assistantOriginSettings", () => {
  // A throwaway key made for this test.
  const pem = generateKeyPairSync("ed25519")
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();

  const secrets = { clientId: "id.access", clientSecret: "secret-value", privateKey: pem };

  it.each([
    ["testing", "assistant-origin-testing.prumod.eu", "assistant-origin-testing"],
    ["production", "assistant-origin.prumod.eu", "assistant-origin-production"],
  ] as const)(
    "takes the hostname and audience of the %s stage from the stage table",
    (stage, hostname, audience) => {
      // result verification
      expect(assistantOriginSettings(stage, secrets)).toEqual({
        ASSISTANT_ORIGIN_HOSTNAME: hostname,
        ASSISTANT_ORIGIN_AUDIENCE: audience,
        ASSISTANT_ORIGIN_CLIENT_ID: "id.access",
        ASSISTANT_ORIGIN_CLIENT_SECRET: "secret-value",
        ASSISTANT_ORIGIN_PRIVATE_KEY: pem.trim(),
      });
    },
  );

  it("leaves out each secret that is empty, as an unset GitHub secret arrives, and keeps the public values", () => {
    // result verification
    expect(
      assistantOriginSettings("testing", { clientId: "", clientSecret: "  ", privateKey: "" }),
    ).toEqual({
      ASSISTANT_ORIGIN_HOSTNAME: "assistant-origin-testing.prumod.eu",
      ASSISTANT_ORIGIN_AUDIENCE: "assistant-origin-testing",
    });
  });

  it("stops the deploy for a private key that is not a PKCS8 PEM, without quoting it", () => {
    // result verification
    expect(() =>
      assistantOriginSettings("testing", { ...secrets, privateKey: "secret-not-a-pem" }),
    ).toThrow(new Error("ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM private key."));
  });

  it("stops the deploy for a stage that has no origin", () => {
    // result verification
    expect(() => assistantOriginSettings("dev", secrets)).toThrow(
      "The assistant origin has no stage dev.",
    );
  });
});

describe("assistantLoginPassword", () => {
  it("leaves the login out when the password is empty", () => {
    expect(assistantLoginPassword("")).toBeUndefined();
    expect(assistantLoginPassword("  ")).toBeUndefined();
  });

  it("accepts 32 to 128 letters, digits and hyphens", () => {
    expect(assistantLoginPassword("a".repeat(32))).toBe("a".repeat(32));
    expect(assistantLoginPassword(`A-9${"b".repeat(125)}`)).toHaveLength(128);
  });

  it.each([
    ["31 characters", "a".repeat(31)],
    ["129 characters", "a".repeat(129)],
    ["a plus sign", `${"a".repeat(31)}+`],
  ])("rejects %s", (_name, value) => {
    expect(() => assistantLoginPassword(value)).toThrow(
      /CAIRN_ASSISTANT_PASSWORD must be 32 to 128/,
    );
  });

  it("never quotes the rejected value", () => {
    const value = `${"secret-".repeat(5)}+`;

    expect(() => assistantLoginPassword(value)).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("secret") }),
    );
  });
});

describe("collectorPassword", () => {
  it("accepts 32 to 128 letters, digits and hyphens", () => {
    expect(collectorPassword("a".repeat(32))).toBe("a".repeat(32));
    expect(collectorPassword(`A-9${"b".repeat(125)}`)).toHaveLength(128);
  });

  it.each([
    ["an empty value", ""],
    ["31 characters", "a".repeat(31)],
    ["129 characters", "a".repeat(129)],
    ["a plus sign", `${"a".repeat(31)}+`],
    ["a slash", `${"a".repeat(31)}/`],
  ])("rejects %s", (_name, value) => {
    expect(() => collectorPassword(value)).toThrow(/CAIRN_COLLECTOR_PASSWORD must be 32 to 128/);
  });

  it("never quotes the rejected value", () => {
    const value = `${"secret-".repeat(5)}+`;

    expect(() => collectorPassword(value)).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("secret") }),
    );
  });
});
