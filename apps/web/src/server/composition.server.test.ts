import { describe, expect, it } from "vitest";
import { ScriptedAssistantRuntime } from "../pages/assistant/assistant.js";
import { createAssistantRuntime } from "./composition.server.js";

const request = {
  instructions: "",
  messages: [],
  tools: { definitions: () => [], call: async () => Promise.reject(new Error("no tools")) },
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

  it("uses the scripted fake on a local stage with no provider", () => {
    // result verification
    expect(createAssistantRuntime({ DEPLOYMENT_STAGE: "dev" }).runtime).toBeInstanceOf(
      ScriptedAssistantRuntime,
    );
  });
});
