import { afterEach, describe, expect, it, vi } from "vitest";
import { ScriptedAssistantRuntime } from "./pages/discovery/modules/assistant/assistant.js";
import { AiSdkAssistantRuntime } from "./pages/discovery/modules/assistant/assistant.server.js";
import {
  assistantProviderOf,
  createAlertClient,
  createAssistantRuntime,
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
