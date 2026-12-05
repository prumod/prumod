import { describe, expect, it } from "vitest";
import { readConfig } from "./config.server.js";

const production = {
  APP_ORIGIN: "https://app.example.test",
  APP_ENV: "production",
  BETTER_AUTH_SECRET: "x".repeat(32),
  DATABASE_URL: "postgres://localhost/prumod",
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  BOOTSTRAP_ADMIN_EMAIL: "Admin@Example.test",
};

describe("the server config", () => {
  it("reads a complete environment into the config the server uses", () => {
    // result verification
    expect(readConfig(production)).toEqual({
      appEnvironment: "production",
      databaseURL: "postgres://localhost/prumod",
      origin: "https://app.example.test",
      auth: {
        APP_ORIGIN: "https://app.example.test",
        APP_ENV: "production",
        BETTER_AUTH_SECRET: "x".repeat(32),
        GOOGLE_CLIENT_ID: "client-id",
        GOOGLE_CLIENT_SECRET: "client-secret",
        GOOGLE_TEST_ID_TOKEN_SECRET: undefined,
      },
      bootstrapAdministratorEmail: "admin@example.test",
      revision: "local",
      port: 3000,
    });
  });

  it("reads the git sha and the port when they are set", () => {
    // result verification
    expect(readConfig({ ...production, GIT_SHA: "abc123", PORT: "8080" })).toMatchObject({
      revision: "abc123",
      port: 8080,
    });
  });

  it("trims the values it reads and drops a blank test secret", () => {
    // result verification
    expect(
      readConfig({
        ...production,
        APP_ORIGIN: " https://app.example.test/ ",
        BOOTSTRAP_ADMIN_EMAIL: " Admin@Example.test ",
        GOOGLE_TEST_ID_TOKEN_SECRET: "   ",
      }),
    ).toMatchObject({
      origin: "https://app.example.test",
      bootstrapAdministratorEmail: "admin@example.test",
      auth: { GOOGLE_TEST_ID_TOKEN_SECRET: undefined },
    });
  });

  it("accepts HTTP for a development environment", () => {
    // result verification
    expect(
      readConfig({ ...production, APP_ENV: "development", APP_ORIGIN: "http://localhost:3000" }),
    ).toMatchObject({ appEnvironment: "development", origin: "http://localhost:3000" });
  });

  it.each([
    ["a missing DATABASE_URL", { DATABASE_URL: undefined }, "DATABASE_URL is required."],
    ["a blank GOOGLE_CLIENT_ID", { GOOGLE_CLIENT_ID: "  " }, "GOOGLE_CLIENT_ID is required."],
    ["a missing APP_ENV", { APP_ENV: undefined }, "APP_ENV is required."],
    [
      "an unknown APP_ENV",
      { APP_ENV: "staging" },
      "APP_ENV must be development, test, or production.",
    ],
    [
      "a missing APP_ORIGIN",
      { APP_ORIGIN: undefined },
      "APP_ORIGIN must be a valid HTTP or HTTPS URL.",
    ],
    [
      "an APP_ORIGIN that is not a URL",
      { APP_ORIGIN: "not a url" },
      "APP_ORIGIN must be a valid HTTP or HTTPS URL.",
    ],
    [
      "an APP_ORIGIN that is not HTTP or HTTPS",
      { APP_ORIGIN: "ftp://app.example.test" },
      "APP_ORIGIN must be HTTP or HTTPS.",
    ],
    [
      "HTTP in production",
      { APP_ORIGIN: "http://app.example.test" },
      "Production APP_ORIGIN must use HTTPS.",
    ],
    [
      "a secret shorter than 32 characters",
      { BETTER_AUTH_SECRET: "x".repeat(31) },
      "BETTER_AUTH_SECRET must contain at least 32 characters.",
    ],
    ["a missing secret", { BETTER_AUTH_SECRET: undefined }, "BETTER_AUTH_SECRET is required."],
    ["a PORT that is not a number", { PORT: "abc" }, "PORT must be between 1 and 65535."],
    ["a blank PORT", { PORT: "" }, "PORT must be between 1 and 65535."],
    ["a PORT of 0", { PORT: "0" }, "PORT must be between 1 and 65535."],
    ["a PORT above 65535", { PORT: "65536" }, "PORT must be between 1 and 65535."],
    ["a PORT with a fraction", { PORT: "80.5" }, "PORT must be between 1 and 65535."],
  ])("rejects %s with its message", (_case, override, message) => {
    // result verification
    expect(() => readConfig({ ...production, ...override })).toThrow(message);
  });
});
