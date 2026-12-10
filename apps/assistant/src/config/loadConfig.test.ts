import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadConfig } from "./loadConfig.ts";

const pem = (type: "ed25519" | "rsa") => {
  const { publicKey } =
    type === "ed25519"
      ? generateKeyPairSync("ed25519")
      : generateKeyPairSync("rsa", { modulusLength: 2048 });

  return publicKey.export({ type: "spki", format: "pem" }).toString();
};

const privatePem = () =>
  generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString();

const environment = (overrides: Record<string, string | undefined> = {}) => ({
  ASSISTANT_STAGE: "testing",
  ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: pem("ed25519"),
  ASSISTANT_DATABASE_URL: "postgres://assistant_testing@example.invalid/db",
  ...overrides,
});

// What a thrown value shows when printed or serialized: its message and its own properties.
const printedError = (action: () => void): string => {
  try {
    action();

    return "";
  } catch (error) {
    return `${String(error)} ${JSON.stringify(error)}`;
  }
};

describe("loadConfig", () => {
  it("takes the port, audience and database login of the testing stage", () => {
    const config = loadConfig(environment({ ASSISTANT_STAGE: "testing" }));

    expect(config).toMatchObject({
      stage: "testing",
      port: 4101,
      audience: "assistant-origin-testing",
      databaseUrl: "postgres://assistant_testing@example.invalid/db",
    });
    expect(config.publicKey.asymmetricKeyType).toBe("ed25519");
  });

  it("takes the port and audience of the production stage", () => {
    expect(
      loadConfig(
        environment({
          ASSISTANT_STAGE: "production",
          ASSISTANT_DATABASE_URL: "postgres://assistant_production@example.invalid/db",
        }),
      ),
    ).toMatchObject({
      stage: "production",
      port: 4102,
      audience: "assistant-origin-production",
    });
  });

  it("rejects an unknown or missing stage", () => {
    expect(() => loadConfig(environment({ ASSISTANT_STAGE: "staging" }))).toThrow();
    expect(() => loadConfig(environment({ ASSISTANT_STAGE: undefined }))).toThrow();
  });

  it("rejects a missing database URL or public key", () => {
    expect(() => loadConfig(environment({ ASSISTANT_DATABASE_URL: undefined }))).toThrow();
    expect(() => loadConfig(environment({ ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: undefined }))).toThrow();
  });

  it.each([
    [
      "the group role",
      "testing",
      "postgres://cairn_assistant@example.invalid/db",
      "assistant_testing",
    ],
    [
      "the other stage's login",
      "testing",
      "postgres://assistant_production@example.invalid/db",
      "assistant_testing",
    ],
    ["no login", "testing", "postgres://example.invalid/db", "assistant_testing"],
    [
      "the other stage's login, in production",
      "production",
      "postgres://assistant_testing@example.invalid/db",
      "assistant_production",
    ],
  ])("refuses a database URL that signs in as %s", (_name, stage, databaseUrl, login) => {
    expect(() =>
      loadConfig(environment({ ASSISTANT_STAGE: stage, ASSISTANT_DATABASE_URL: databaseUrl })),
    ).toThrow(login);
  });

  it("rejects a public key that is not Ed25519 at load", () => {
    expect(() => loadConfig(environment({ ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: pem("rsa") }))).toThrow(
      /ed25519/i,
    );
  });

  it("rejects a private key where the public key belongs", () => {
    expect(() =>
      loadConfig(environment({ ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: privatePem() })),
    ).toThrow(/public key/i);
  });

  it("rejects a private key appended to a public key", () => {
    expect(() =>
      loadConfig(environment({ ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: pem("ed25519") + privatePem() })),
    ).toThrow(/public key/i);
  });

  it("takes the login from a percent-encoded URL, as the driver decodes it", () => {
    expect(
      loadConfig(
        environment({
          ASSISTANT_DATABASE_URL: "postgres://%61ssistant_testing@example.invalid/db",
        }),
      ).databaseUrl,
    ).toBe("postgres://%61ssistant_testing@example.invalid/db");
  });

  it("does not echo a malformed database URL, since the parser's error carries its input", () => {
    const printed = printedError(() =>
      loadConfig(
        environment({
          ASSISTANT_DATABASE_URL: "postgres://assistant_testing:synthetic-secret@[bad/db",
        }),
      ),
    );

    expect(printed).toContain("ASSISTANT_DATABASE_URL");
    expect(printed).not.toContain("synthetic-secret");
    expect(printed).not.toContain("assistant_testing");
  });

  it("refuses a database URL that is not a postgres URL, and does not echo it", () => {
    const printed = printedError(() =>
      loadConfig(
        environment({
          ASSISTANT_DATABASE_URL: "https://assistant_testing:synthetic-secret@example.invalid/db",
        }),
      ),
    );

    expect(printed).toContain("ASSISTANT_DATABASE_URL");
    expect(printed).not.toContain("synthetic-secret");
  });

  it.each([
    ["no database name", "postgres://assistant_testing@example.invalid"],
    ["an empty database name", "postgres://assistant_testing@example.invalid/"],
    ["no host", "postgres://assistant_testing@/db"],
    ["the placeholder host -", "postgres://assistant_testing@-/db"],
    ["a leading space before the protocol", " postgres://assistant_testing@example.invalid/db"],
    ["a host spelled %2D, which the driver reads as -", "postgres://assistant_testing@%2D/db"],
  ])("refuses a postgres URL with %s, which the driver cannot read", (_name, databaseUrl) => {
    expect(() => loadConfig(environment({ ASSISTANT_DATABASE_URL: databaseUrl }))).toThrow(
      /ASSISTANT_DATABASE_URL/,
    );
  });

  it.each([
    ["a login", "?user=cairn_web"],
    ["a host", "?host=example.invalid"],
    ["a database", "?database=cairn"],
    ["a database, under its libpq name", "?dbname=cairn"],
    ["session options", "?options=-c%20role%3Dcairn_web"],
    ["a login spelled with an escape", "?%75ser=cairn_web"],
  ])(
    "refuses a database URL whose query string sets %s, which the login check does not see",
    (_name, query) => {
      expect(() =>
        loadConfig(
          environment({
            ASSISTANT_DATABASE_URL: `postgres://assistant_testing@example.invalid/db${query}`,
          }),
        ),
      ).toThrow(/only the sslmode and channel_binding query parameters/);
    },
  );

  it("takes a database URL whose query string sets sslmode and channel_binding", () => {
    const databaseUrl =
      "postgres://assistant_testing@example.invalid/db?sslmode=require&channel_binding=require";

    expect(loadConfig(environment({ ASSISTANT_DATABASE_URL: databaseUrl })).databaseUrl).toBe(
      databaseUrl,
    );
  });

  it("rejects text that is not a PEM public key", () => {
    expect(() =>
      loadConfig(environment({ ASSISTANT_ORIGIN_PUBLIC_KEY_PEM: "not a key" })),
    ).toThrow();
  });
});
