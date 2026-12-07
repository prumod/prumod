// How the evaluation runs a model: OpenCode, pinned to one version, as a headless agent whose only
// tools are the assistant's (served by toolServer.ts). The settings here are the harness that the
// fingerprint covers: change one and the committed report no longer matches (design «Assistant
// evaluation», Reports and gate).
import { spawn } from "node:child_process";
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
              // The tool server starts with an empty environment: only the two eval variables reach it.
              command: [
                "/usr/bin/env",
                "-i",
                `EVAL_REQUEST_ID=${toolServer.requestId}`,
                `EVAL_TRACE_PATH=${toolServer.tracePath}`,
                process.execPath,
                TOOL_SERVER_PATH,
              ],
              enabled: true,
            },
          },
  };
}

/** The variables a child process inherits. Every other variable of the parent, a secret included, stays with the parent. */
export const INHERITED_ENVIRONMENT = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TERM",
  "TMPDIR",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
] as const;

/** The allowlisted part of an environment: the names in `INHERITED_ENVIRONMENT` that it sets. */
export function inheritedEnvironment(source: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    INHERITED_ENVIRONMENT.flatMap((name) => {
      const value = source[name];

      return value === undefined ? [] : [[name, value] as const];
    }),
  );
}

/**
 * The environment of one OpenCode run: the allowlisted variables, an empty configuration directory in
 * place of the user's, and the inline configuration. The data directory is inherited, so authentication stays.
 */
export function opencodeEnvironment(
  configDirectory: string,
  config: ReturnType<typeof harnessConfigOf>,
): NodeJS.ProcessEnv {
  return {
    ...inheritedEnvironment(process.env),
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

/** What one child process did: its exit code (null when a signal ended it), whether the timeout ended it, and its stdout. */
export type ChildRun = {
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly stdout: string;
};

/** Ends a child's whole process group, so a background process it started does not outlive the run. */
function killGroup(pid: number | undefined) {
  if (pid === undefined) return;

  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // The group has already ended, which is what killing it was for.
  }
}

/**
 * Runs a command as the leader of its own process group, with its stdout collected. When the timeout
 * passes, or when the command has exited, the group is killed, so no child it started outlives the run.
 */
export function runChild(
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly env: NodeJS.ProcessEnv;
    readonly timeoutMs: number;
  },
): Promise<ChildRun> {
  return new Promise((resolve) => {
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ["ignore", "pipe", "ignore"],
    });

    let stdout = "";
    let timedOut = false;

    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));

    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child.pid);
    }, options.timeoutMs);

    child.on("exit", () => killGroup(child.pid));

    child.on("error", () => {
      clearTimeout(timer);
      resolve({ exitCode: null, timedOut, stdout });
    });

    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, timedOut, stdout });
    });
  });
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
