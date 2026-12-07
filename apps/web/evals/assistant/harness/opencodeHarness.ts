// How the evaluation runs a model: OpenCode, pinned to one version, as a headless agent whose only
// tools are the assistant's (served by toolServer.ts). The settings here are the harness that the
// fingerprint covers: change one and the committed report no longer matches (design «Assistant
// evaluation», Reports and gate).
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The OpenCode version the harness was built and captured against; any other version stops the run. */
export const OPENCODE_VERSION = "2.4.5";

/** The agent the evaluation runs: its prompt is the assistant's instructions. */
export const AGENT_NAME = "cairn-eval";

/** The MCP server's name; OpenCode names each of its tools `prumod_<tool>`. */
export const TOOL_SERVER_NAME = "prumod";

/** The free model the design names; the runner records the model it used, and free models come and go. */
export const DEFAULT_EVAL_MODEL = "opencode/deepseek-v4.1-flash-free";

/** The tool server's source, which OpenCode runs with Bun. */
export const TOOL_SERVER_PATH = fileURLToPath(new URL("./toolServer.ts", import.meta.url));

/** The settings that decide what the model receives besides the instructions; they are fingerprinted. */
export const HARNESS_SETTINGS = {
  opencodeVersion: OPENCODE_VERSION,
  agent: AGENT_NAME,
  toolServer: TOOL_SERVER_NAME,
  builtInTools: "denied",
  claudeCodeCompatibility: "disabled",
  userConfiguration: "isolated",
};

export type HarnessConfigInput = {
  /** The assistant's instructions, which become the agent's prompt. */
  readonly instructions: string;
  /** The tool server for one trial; null for the capture, which needs no tools. */
  readonly toolServer: { readonly requestId: string; readonly tracePath: string } | null;
  /** The provider's base URL for the capture, which records the request instead of calling a model. */
  readonly providerBaseURL?: string;
};

/**
 * The OpenCode configuration as one JSON document. Built-in tools are denied, so the model can act
 * only through the assistant's tools; the user's own OpenCode and Claude Code configuration is not read.
 * A field that is undefined is left out of the JSON, so an absent provider or tool server is no field.
 */
export function harnessConfigOf(input: HarnessConfigInput) {
  const toolServer = input.toolServer;

  return {
    $schema: "https://opencode.ai/config.json",
    share: "disabled",
    permission: { "*": "deny", [`${TOOL_SERVER_NAME}_*`]: "allow" },
    agent: {
      [AGENT_NAME]: {
        mode: "primary",
        description: "Avaliação do assistente (Prumod)",
        prompt: input.instructions,
      },
    },
    provider:
      input.providerBaseURL === undefined
        ? undefined
        : { opencode: { options: { baseURL: input.providerBaseURL } } },
    mcp:
      toolServer === null
        ? undefined
        : {
            [TOOL_SERVER_NAME]: {
              type: "local",
              command: [process.execPath, TOOL_SERVER_PATH],
              enabled: true,
              environment: {
                EVAL_REQUEST_ID: toolServer.requestId,
                EVAL_TRACE_PATH: toolServer.tracePath,
              },
            },
          },
  };
}

/**
 * The environment of one OpenCode run: an empty configuration directory in place of the user's, and
 * the inline configuration. Authentication stays in the data directory, which is not changed.
 */
export function opencodeEnvironment(
  configDirectory: string,
  config: ReturnType<typeof harnessConfigOf>,
) {
  return {
    ...process.env,
    XDG_CONFIG_HOME: configDirectory,
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
  };
}

/** A new empty directory for one run's configuration and working files. */
export function newRunDirectory(prefix: string) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  const configDirectory = join(directory, "config");

  mkdirSync(configDirectory);

  return { directory, configDirectory };
}

/** The command line of one headless run: the agent, the model, the title, then the message after `--`. */
export function opencodeArguments(model: string, message: string) {
  return [
    "run",
    "--standalone",
    "--format",
    "json",
    "--agent",
    AGENT_NAME,
    "--model",
    model,
    "--title",
    "avaliacao-assistente",
    "--",
    message,
  ];
}
