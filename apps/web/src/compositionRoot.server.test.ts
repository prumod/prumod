import { describe, expect, it } from "vitest";
import { ScriptedAssistantRuntime } from "./pages/discovery/modules/assistant/assistant.js";
import { AiSdkAssistantRuntime } from "./pages/discovery/modules/assistant/assistant.server.js";
import { createAssistantRuntime } from "./compositionRoot.server.js";

const request = {
  instructions: "",
  messages: [],
  tools: {
    definitions: () => [],
    hasPendingConfirmation: () => false,
    call: async () => Promise.reject(new Error("no tools")),
  },
  maxSteps: 1,
};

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
