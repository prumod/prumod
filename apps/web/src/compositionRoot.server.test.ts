import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OriginNotConfigured,
  ScriptedAssistantRuntime,
  UnconfiguredAssistantOrigin,
} from "./pages/discovery/modules/assistant/assistant.js";
import {
  AiSdkAssistantRuntime,
  AssistantOriginClient,
} from "./pages/discovery/modules/assistant/assistant.server.js";
import {
  assistantProviderOf,
  createAlertClient,
  createAssistantOrigin,
  createAssistantRuntime,
  createServices,
  SCRIPTED_MODEL_UNAVAILABLE_COOKIE,
} from "./compositionRoot.server.js";

const request = {
  instructions: "",
  messages: [],
  tools: {
    definitions: () => [],
    hasPendingConfirmation: () => false,
    call: async () => Promise.reject(new Error("no tools")),
    reject: () => {
      throw new Error("no tools");
    },
    limitRefused: () => false,
  },
  maxSteps: 1,
};

describe("the provider that the privacy page names", () => {
  // SAFETY: only the choice of provider is read here; the binding is never called.
  const AI = {} as never;

  // SAFETY: a stage's configuration can name a provider the schema does not know; the type forbids it.
  const NOT_A_PROVIDER = "gpt" as never;

  it.each([
    [
      "an Anthropic key wins on a hosted stage",
      { DEPLOYMENT_STAGE: "production", AI, ANTHROPIC_API_KEY: "key" },
      "anthropic",
    ],
    [
      "ASSISTANT_PROVIDER=anthropic",
      { ASSISTANT_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "key" },
      "anthropic",
    ],
    ["the AI binding on a hosted stage", { DEPLOYMENT_STAGE: "testing", AI }, "workers-ai"],
    ["a hosted stage with no provider", { DEPLOYMENT_STAGE: "production" }, "unconfigured"],
    ["a local stage", {}, "scripted"],
    [
      "an Anthropic base URL override (a gateway the Prumod does not name)",
      {
        ASSISTANT_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "key",
        ANTHROPIC_BASE_URL: "https://gateway.test/v1",
      },
      "anthropic-compatible",
    ],
    [
      "an ASSISTANT_PROVIDER that is none of the three (no runtime can be built)",
      { DEPLOYMENT_STAGE: "production", AI, ASSISTANT_PROVIDER: NOT_A_PROVIDER },
      "unconfigured",
    ],
    [
      "ASSISTANT_PROVIDER=anthropic with no key (no runtime can be built)",
      { ASSISTANT_PROVIDER: "anthropic" },
      "unconfigured",
    ],
    [
      "ASSISTANT_PROVIDER=workers-ai with no AI binding (no runtime can be built)",
      { DEPLOYMENT_STAGE: "production", ASSISTANT_PROVIDER: "workers-ai" },
      "unconfigured",
    ],
  ] as const)("is the one that runs: %s", (_case, env, provider) => {
    // result verification: the same choice that builds the runtime
    expect(assistantProviderOf(env)).toBe(provider);
  });

  it("logs a configuration that cannot build a runtime, by its error class only", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    assistantProviderOf({ DEPLOYMENT_STAGE: "production", ASSISTANT_PROVIDER: "workers-ai" });

    // communication verification
    expect(logged.mock.calls).toEqual([
      [JSON.stringify({ event: "assistant_misconfigured", errorClass: "Error" })],
    ]);
    logged.mockRestore();
  });
});

describe("the assistant runtime of a stage", () => {
  it.each(["testing", "production"])(
    "answers as unavailable, not with the scripted fake, on %s with no provider",
    async (stage) => {
      const { runtime } = createAssistantRuntime({ DEPLOYMENT_STAGE: stage });

      // result verification
      expect(runtime).not.toBeInstanceOf(ScriptedAssistantRuntime);
      await expect(runtime.run(request)).resolves.toMatchObject({
        outcome: "unavailable",
        unavailableReason: "error",
      });
    },
  );

  // SAFETY: the runtime only hands the binding to workers-ai-provider, and no request runs here.
  const AI = {} as never;

  it.each(["testing", "production"])("uses the Workers AI binding on %s", (stage) => {
    // result verification
    expect(createAssistantRuntime({ DEPLOYMENT_STAGE: stage, AI }).runtime).toBeInstanceOf(
      AiSdkAssistantRuntime,
    );
  });

  it.each(["testing", "production"])("prefers an Anthropic key to Workers AI on %s", (stage) => {
    const { runtime } = createAssistantRuntime({
      DEPLOYMENT_STAGE: stage,
      AI,
      ANTHROPIC_API_KEY: "test-anthropic-key",
    });

    // result verification
    expect(runtime).toMatchObject({ model: { provider: expect.stringContaining("anthropic") } });
  });

  it("uses the same scripted runtime as tests on demo, even with live credentials and a forged test cookie", async () => {
    const env = {
      DEPLOYMENT_STAGE: "demo",
      APP_ENV: "test",
      READ_ONLY: "true",
      ASSISTANT_PROVIDER: "anthropic",
      AI,
      ANTHROPIC_API_KEY: "test-anthropic-key",
    } as const;

    const { runtime } = createAssistantRuntime(env, forgedRequest());

    // result verification
    expect(runtime).toBeInstanceOf(ScriptedAssistantRuntime);
    await expect(
      runtime.run({
        ...request,
        messages: [{ role: "user", content: "qual é a melhor?" }],
      }),
    ).resolves.toMatchObject({ outcome: "completed" });
    expect(assistantProviderOf(env)).toBe("scripted");
    expect(createAssistantRuntime(env).runtime).not.toBe(runtime);
  });
  it.each([
    ["testing", { DEPLOYMENT_STAGE: "testing", AI }],
    ["a read-only stage that names a provider", { ASSISTANT_PROVIDER: "scripted" as const }],
  ])("keeps the assistant off on %s, read-only", async (_case, env) => {
    const readOnly = { ...env, READ_ONLY: "true" };
    const { runtime } = createAssistantRuntime(readOnly);

    // result verification: no model is reached, and the privacy page says so
    expect(runtime).not.toBeInstanceOf(ScriptedAssistantRuntime);
    expect(runtime).not.toBeInstanceOf(AiSdkAssistantRuntime);
    await expect(runtime.run(request)).resolves.toMatchObject({ outcome: "unavailable" });
    expect(assistantProviderOf(readOnly)).toBe("unconfigured");
  });

  it("keeps production's assistant when READ_ONLY is false", () => {
    // result verification
    expect(
      createAssistantRuntime({ DEPLOYMENT_STAGE: "production", AI, READ_ONLY: "false" }).runtime,
    ).toBeInstanceOf(AiSdkAssistantRuntime);
  });

  it.each(["dev", "test", undefined])("refuses Workers AI on the stage %s", (stage) => {
    // result verification
    expect(() =>
      createAssistantRuntime({ DEPLOYMENT_STAGE: stage, ASSISTANT_PROVIDER: "workers-ai", AI }),
    ).toThrow("Workers AI is allowed only in the testing and production environments");
  });

  it("keeps the history threshold of each hosted stage", () => {
    // result verification
    expect(createAssistantRuntime({ DEPLOYMENT_STAGE: "testing", AI }).historyTokenLimit).toBe(
      12_000,
    );
    expect(createAssistantRuntime({ DEPLOYMENT_STAGE: "production", AI }).historyTokenLimit).toBe(
      60_000,
    );
  });

  it("uses the scripted fake on a local stage with no provider", () => {
    // result verification
    expect(createAssistantRuntime({ DEPLOYMENT_STAGE: "dev" }).runtime).toBeInstanceOf(
      ScriptedAssistantRuntime,
    );
  });
});

describe("the assistant origin of a stage", () => {
  const privateKey = generateKeyPairSync("ed25519")
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();

  const configured = {
    ASSISTANT_ORIGIN_HOSTNAME: "assistant-origin-testing.prumod.eu",
    ASSISTANT_ORIGIN_AUDIENCE: "assistant-origin-testing",
    ASSISTANT_ORIGIN_CLIENT_ID: "access-client-id.test",
    ASSISTANT_ORIGIN_CLIENT_SECRET: "access-client-secret-test",
    ASSISTANT_ORIGIN_PRIVATE_KEY: privateKey,
  };

  it("is the client of the hostname when the five values are set", () => {
    // result verification
    expect(createAssistantOrigin(configured)).toBeInstanceOf(AssistantOriginClient);
  });

  it.each([
    ["a local stage with none of them", {}],
    [
      "every value blank, as an unset GitHub secret arrives",
      Object.fromEntries(Object.keys(configured).map((name) => [name, ""])),
    ],
    [
      "a stage whose secrets are not set",
      {
        ...configured,
        ASSISTANT_ORIGIN_CLIENT_SECRET: "",
        ASSISTANT_ORIGIN_PRIVATE_KEY: undefined,
      },
    ],
    [
      "a stage with the secrets but no hostname",
      { ...configured, ASSISTANT_ORIGIN_HOSTNAME: undefined },
    ],
  ])("is not configured on %s, and refuses instead of crashing", async (_name, env) => {
    const origin = createAssistantOrigin(env);

    const result = await origin.readConversationHeader({
      sessionId: "s",
      conversationId: "9f1c2c2e-3b52-4a5e-8f55-1d3b6c5d7e11",
      now: new Date(),
    });

    // result verification
    expect(origin).toBeInstanceOf(UnconfiguredAssistantOrigin);
    expect(!result.isOk && result.error).toBeInstanceOf(OriginNotConfigured);
  });

  it.each([
    [
      "ASSISTANT_ORIGIN_PRIVATE_KEY",
      { ASSISTANT_ORIGIN_PRIVATE_KEY: "super-secret-but-not-a-pem" },
      "ASSISTANT_ORIGIN_PRIVATE_KEY must be a PKCS8 PEM private key.",
    ],
    [
      "ASSISTANT_ORIGIN_HOSTNAME",
      { ASSISTANT_ORIGIN_HOSTNAME: "https://x.invalid/path" },
      "ASSISTANT_ORIGIN_HOSTNAME must be a hostname.",
    ],
  ])("refuses a malformed %s with a message that quotes no value", (_name, wrong, message) => {
    // result verification
    expect(() => createAssistantOrigin({ ...configured, ...wrong })).toThrow(new Error(message));
  });

  it("is built only when the use case is read, so a malformed value cannot break the other server functions", () => {
    // SAFETY: the repositories only keep the database; no query runs in this test.
    const database = {} as never;

    const services = createServices(database, {
      ...configured,
      ASSISTANT_ORIGIN_PRIVATE_KEY: "bad",
    });

    // result verification
    expect(services.listLotes).toBeDefined();
    expect(() => services.readOriginConversation).toThrow("ASSISTANT_ORIGIN_PRIVATE_KEY");
  });
});

/** A page request that carries the scripted model's unavailable cookie, as a visitor could forge it. */
function forgedRequest() {
  return new Request("https://prumod.test/descoberta", {
    headers: { cookie: `${SCRIPTED_MODEL_UNAVAILABLE_COOKIE}=dailyLimit` },
  });
}

describe("the scripted model", () => {
  it.each(["testing", "production"])("is refused on the hosted stage %s", (stage) => {
    // result verification
    expect(() =>
      createAssistantRuntime(
        { DEPLOYMENT_STAGE: stage, APP_ENV: "test", ASSISTANT_PROVIDER: "scripted" },
        forgedRequest(),
      ),
    ).toThrow("The scripted model is allowed only on local stages");
  });

  it.each(["testing", "production"])(
    "ignores a forged unavailable cookie on the hosted stage %s",
    async (stage) => {
      const { runtime } = createAssistantRuntime(
        { DEPLOYMENT_STAGE: stage, APP_ENV: "test" },
        forgedRequest(),
      );

      // result verification: the hosted stage's own answer, not the cookie's reason
      await expect(runtime.run(request)).resolves.toMatchObject({ unavailableReason: "error" });
    },
  );

  it("ignores a forged unavailable cookie on a local stage outside the test environment", async () => {
    const { runtime } = createAssistantRuntime(
      { DEPLOYMENT_STAGE: "dev", APP_ENV: "development" },
      forgedRequest(),
    );

    // A request the scripted model answers without a tool.
    const opinion = {
      ...request,
      messages: [{ role: "user" as const, content: "qual é a melhor?" }],
    };

    // result verification
    expect(runtime).toBeInstanceOf(ScriptedAssistantRuntime);
    await expect(runtime.run(opinion)).resolves.toMatchObject({ outcome: "completed" });
  });

  it("ignores the unavailable cookie when the test environment uses Anthropic", () => {
    const { runtime } = createAssistantRuntime(
      {
        DEPLOYMENT_STAGE: "test",
        APP_ENV: "test",
        ASSISTANT_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "test-anthropic-key",
      },
      forgedRequest(),
    );

    // result verification
    expect(runtime).toBeInstanceOf(AiSdkAssistantRuntime);
  });

  it("answers with the cookie's reason on the local test stage", async () => {
    const { runtime } = createAssistantRuntime(
      { DEPLOYMENT_STAGE: "test", APP_ENV: "test" },
      forgedRequest(),
    );

    // result verification
    await expect(runtime.run(request)).resolves.toMatchObject({
      outcome: "unavailable",
      unavailableReason: "dailyLimit",
    });
  });
});

describe("the alert client of a stage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The URLs the alert client posted to while sending one alert. */
  async function postsOf(env: Parameters<typeof createAlertClient>[0]) {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const posted: string[] = [];

    vi.stubGlobal("fetch", async (url: string | URL) => {
      posted.push(String(url));

      return new Response("{}", { status: 200 });
    });

    await createAlertClient(env).send("assistant_model_failed");

    return posted;
  }

  it("sends the alert to PostHog on production with a project token", async () => {
    // communication verification
    expect(
      await postsOf({ DEPLOYMENT_STAGE: "production", POSTHOG_PROJECT_TOKEN: "phc_test" }),
    ).toHaveLength(1);
  });

  it.each(["testing", "dev", "test", undefined])(
    "only logs the alert on the stage %s, even with a project token",
    async (stage) => {
      // communication verification
      expect(await postsOf({ DEPLOYMENT_STAGE: stage, POSTHOG_PROJECT_TOKEN: "phc_test" })).toEqual(
        [],
      );
    },
  );

  it("only logs the alert on production without a project token", async () => {
    // communication verification
    expect(await postsOf({ DEPLOYMENT_STAGE: "production" })).toEqual([]);
  });
});
