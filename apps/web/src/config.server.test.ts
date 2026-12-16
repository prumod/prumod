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
      readOnly: false,
      demoAssistant: false,
      auth: {
        APP_ORIGIN: "https://app.example.test",
        APP_ENV: "production",
        BETTER_AUTH_SECRET: "x".repeat(32),
        GOOGLE_CLIENT_ID: "client-id",
        GOOGLE_CLIENT_SECRET: "client-secret",
        GOOGLE_TEST_ID_TOKEN_SECRET: undefined,
        GUEST_ROLES: [],
        READ_ONLY: false,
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

  it("lets local development run without a Google client or a bootstrap administrator", () => {
    const config = readConfig({
      ...production,
      APP_ENV: "development",
      APP_ORIGIN: "http://localhost:3001",
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: " ",
      BOOTSTRAP_ADMIN_EMAIL: undefined,
    });

    // result verification
    expect(config.auth).toMatchObject({
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    });
    expect(config.bootstrapAdministratorEmail).toBeUndefined();
  });

  const both = ["administrator", "user"];

  it.each([
    ["local development on localhost", "development", "http://localhost:3001", both],
    ["local development on 127.0.0.1", "development", "http://127.0.0.1:3001", both],
    ["development on a public origin", "development", "https://testing.prumod.eu", []],
    ["the test environment", "test", "http://127.0.0.1:3001", []],
    ["production", "production", "https://prumod.eu", []],
  ])("lets in the guests of %s", (_case, appEnv, origin, roles) => {
    // result verification
    expect(readConfig({ ...production, APP_ENV: appEnv, APP_ORIGIN: origin }).auth).toMatchObject({
      GUEST_ROLES: roles,
    });
  });

  // testing and demo, as packages/infra/alchemy.run.ts configures them.
  const readOnlyStage = {
    ...production,
    APP_ORIGIN: "https://demo.prumod.eu",
    DEPLOYMENT_STAGE: "demo",
    READ_ONLY: "true",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    BOOTSTRAP_ADMIN_EMAIL: "",
  };

  it("makes a read-only stage read-only, with the read-only guest and without Google", () => {
    const config = readConfig(readOnlyStage);

    // result verification
    expect(config.readOnly).toBe(true);
    expect(config.auth).toMatchObject({
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
      GUEST_ROLES: ["user"],
    });
    expect(config.bootstrapAdministratorEmail).toBeUndefined();
  });

  it("keeps production writable, without a guest, when READ_ONLY is false", () => {
    const config = readConfig({
      ...production,
      DEPLOYMENT_STAGE: "production",
      READ_ONLY: "false",
    });

    // result verification
    expect(config.readOnly).toBe(false);
    expect(config.auth.GUEST_ROLES).toEqual([]);
  });

  it.each([
    ["testing", "testing"],
    ["demo", "demo"],
  ])("makes the %s stage read-only", (_case, stage) => {
    // result verification
    expect(readConfig({ ...readOnlyStage, DEPLOYMENT_STAGE: stage })).toMatchObject({
      readOnly: true,
      demoAssistant: stage === "demo",
      auth: { GUEST_ROLES: ["user"], READ_ONLY: true },
    });
  });

  it.each([
    ["no stage", undefined],
    ["the production stage", "production"],
  ])(
    "keeps production with %s writable and without a guest, and requires Google",
    (_case, stage) => {
      const writable = { ...production, DEPLOYMENT_STAGE: stage };

      // result verification
      expect(readConfig(writable)).toMatchObject({
        readOnly: false,
        auth: { GUEST_ROLES: [], READ_ONLY: false },
      });
      expect(() => readConfig({ ...writable, GOOGLE_CLIENT_ID: undefined })).toThrow(
        "GOOGLE_CLIENT_ID is required.",
      );
      expect(() => readConfig({ ...writable, BOOTSTRAP_ADMIN_EMAIL: undefined })).toThrow(
        "BOOTSTRAP_ADMIN_EMAIL is required.",
      );
    },
  );

  it.each([
    [
      "a read-only production stage",
      { ...readOnlyStage, DEPLOYMENT_STAGE: "production" },
      "READ_ONLY must be true on the testing and demo stages",
    ],
    [
      "a read-only Worker with no stage",
      { ...readOnlyStage, DEPLOYMENT_STAGE: undefined },
      "READ_ONLY must be true on the testing and demo stages",
    ],
    [
      "a read-only Worker of another stage",
      { ...readOnlyStage, DEPLOYMENT_STAGE: "staging" },
      "READ_ONLY must be true on the testing and demo stages",
    ],
    [
      "a read-only local development Worker",
      {
        ...readOnlyStage,
        APP_ENV: "development",
        APP_ORIGIN: "http://localhost:3001",
        DEPLOYMENT_STAGE: "dev",
      },
      "READ_ONLY must be true on the testing and demo stages",
    ],
    [
      "a writable testing stage",
      { ...production, DEPLOYMENT_STAGE: "testing", READ_ONLY: "false" },
      "READ_ONLY must be true on the testing and demo stages",
    ],
    [
      "a demo stage that leaves READ_ONLY unset",
      { ...production, DEPLOYMENT_STAGE: "demo" },
      "READ_ONLY must be true on the testing and demo stages",
    ],
    [
      "a read-only stage with a Google client",
      { ...readOnlyStage, GOOGLE_CLIENT_ID: "client-id", GOOGLE_CLIENT_SECRET: "client-secret" },
      "A read-only stage has no Google sign-in",
    ],
    [
      "a read-only stage with a bootstrap administrator",
      { ...readOnlyStage, BOOTSTRAP_ADMIN_EMAIL: "admin@example.test" },
      "A read-only stage has no Google sign-in",
    ],
    [
      "an unknown READ_ONLY",
      { ...readOnlyStage, READ_ONLY: "yes" },
      "READ_ONLY must be true or false.",
    ],
  ])("refuses %s", (_case, environment, message) => {
    // result verification
    expect(() => readConfig(environment)).toThrow(message);
  });

  it.each([
    ["a missing DATABASE_URL", { DATABASE_URL: undefined }, "DATABASE_URL is required."],
    ["a blank GOOGLE_CLIENT_ID", { GOOGLE_CLIENT_ID: "  " }, "GOOGLE_CLIENT_ID is required."],
    [
      "a missing GOOGLE_CLIENT_SECRET",
      { GOOGLE_CLIENT_SECRET: undefined },
      "GOOGLE_CLIENT_SECRET is required.",
    ],
    [
      "a missing Google client in the test environment",
      { APP_ENV: "test", GOOGLE_CLIENT_ID: undefined },
      "GOOGLE_CLIENT_ID is required.",
    ],
    [
      "a missing BOOTSTRAP_ADMIN_EMAIL",
      { BOOTSTRAP_ADMIN_EMAIL: undefined },
      "BOOTSTRAP_ADMIN_EMAIL is required.",
    ],
    [
      "a missing bootstrap administrator in the test environment",
      { APP_ENV: "test", BOOTSTRAP_ADMIN_EMAIL: " " },
      "BOOTSTRAP_ADMIN_EMAIL is required.",
    ],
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
