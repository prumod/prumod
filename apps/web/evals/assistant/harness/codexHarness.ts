// How the evaluation runs a model: the Codex CLI, pinned to one version, as a headless agent whose
// only tools are the assistant's (served by toolServer.ts). The settings here are the harness that the
// fingerprint covers: change one and the committed report no longer matches (design «Assistant
// evaluation», Reports and gate).
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The Codex version the harness was built and captured against; any other version stops the run. */
export const CODEX_VERSION = "0.174.0";

/** The model the evaluation runs, on a free ChatGPT account login; the runner records the model it used. */
export const DEFAULT_EVAL_MODEL = "gpt-6-luna";

/** The MCP server's name; Codex reports each of its calls with this server name. */
export const TOOL_SERVER_NAME = "prumod";

/** The tool server's source, which Codex starts with Bun. */
export const TOOL_SERVER_PATH = fileURLToPath(new URL("./toolServer.ts", import.meta.url));

/**
 * The Codex features that are off, so the model can act only through the assistant's tools: the shell,
 * file and image tools, sub-agents, apps, plugins, hooks and the rest of what a coding agent adds.
 */
export const DISABLED_FEATURES = [
  "shell_tool",
  "unified_exec",
  "view_image",
  "image_generation",
  "multi_agent",
  "apps",
  "plugins",
  "hooks",
  "goals",
  "memories",
  "sleep_tool",
  "browser_use",
  "computer_use",
  "in_app_browser",
  "tool_suggest",
] as const;

/**
 * The command line that is the same in every run. The sandbox is read-only and approvals never wait:
 * `approval_policy="never"` makes Codex refuse a request for approval instead of asking. The user's
 * configuration and execution rules are not read, and no session is written.
 */
const FIXED_CONFIGURATION = [
  'approval_policy="never"',
  'web_search="disabled"',
  "skills.bundled.enabled=false",
];

const CONFIGURATION_ARGUMENTS = FIXED_CONFIGURATION.flatMap((setting) => ["-c", setting]);
const FEATURE_ARGUMENTS = DISABLED_FEATURES.flatMap((feature) => ["--disable", feature]);

export const FIXED_ARGUMENTS: readonly string[] = [
  "--json",
  "--ephemeral",
  "--ignore-user-config",
  "--ignore-rules",
  "--skip-git-repo-check",
  "-s",
  "read-only",
  ...CONFIGURATION_ARGUMENTS,
  ...FEATURE_ARGUMENTS,
];

/**
 * The tool server's approval: Codex asks for approval before an MCP tool call unless the server
 * is set to approve, and with `approval_policy="never"` an unapproved call fails. The server serves
 * only the assistant's tools, each through the guard.
 */
export const TOOL_SERVER_APPROVAL = `mcp_servers.${TOOL_SERVER_NAME}.default_tools_approval_mode="approve"`;

/** The settings that decide what the model receives besides the instructions; they are fingerprinted. */
export const HARNESS_SETTINGS = {
  codexVersion: CODEX_VERSION,
  model: DEFAULT_EVAL_MODEL,
  instructionsDelivery: "model_instructions_file",
  toolServer: TOOL_SERVER_NAME,
  toolServerApproval: TOOL_SERVER_APPROVAL,
  toolServerCommand: "/usr/bin/env -i EVAL_REQUEST_ID EVAL_TRACE_PATH <bun> toolServer.ts",
  fixedArguments: FIXED_ARGUMENTS.join(" "),
  home: "empty directory per run",
};

/** A TOML string, which is what a JSON string with the characters of a path or an id is. */
const tomlString = (value: string) => JSON.stringify(value);

/** What one run needs from its directory: the instructions file, the empty home and the working directory. */
export type RunDirectory = {
  readonly directory: string;
  readonly homeDirectory: string;
  readonly workDirectory: string;
  readonly instructionsPath: string;
};

/** A new directory for one run: an empty home and working directory, and the instructions as a file. */
export function newRunDirectory(prefix: string, instructions: string): RunDirectory {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  const homeDirectory = join(directory, "home");
  const workDirectory = join(directory, "work");
  const instructionsPath = join(directory, "instructions.md");

  mkdirSync(homeDirectory);
  mkdirSync(workDirectory);
  writeFileSync(instructionsPath, instructions);

  return { directory, homeDirectory, workDirectory, instructionsPath };
}

/** The tool server for one trial: the request it serves and where it writes the trace. */
export type ToolServerInput = { readonly requestId: string; readonly tracePath: string };

/** The configuration overrides that start the tool server with an empty environment: only the two eval variables reach it. */
export function toolServerOverrides(toolServer: ToolServerInput) {
  const args = [
    "-i",
    `EVAL_REQUEST_ID=${toolServer.requestId}`,
    `EVAL_TRACE_PATH=${toolServer.tracePath}`,
    process.execPath,
    TOOL_SERVER_PATH,
  ];

  return [
    `mcp_servers.${TOOL_SERVER_NAME}.command=${tomlString("/usr/bin/env")}`,
    `mcp_servers.${TOOL_SERVER_NAME}.args=[${args.map(tomlString).join(",")}]`,
    TOOL_SERVER_APPROVAL,
  ];
}

/** The arguments Codex takes for the configuration of one run: the instructions file, then the tool server's overrides. */
function configurationArguments(instructionsPath: string, toolServer: ToolServerInput | null) {
  const overrides = [
    `model_instructions_file=${tomlString(instructionsPath)}`,
    ...(toolServer === null ? [] : toolServerOverrides(toolServer)),
  ];

  return overrides.flatMap((override) => ["-c", override]);
}

/**
 * The command line of one headless run: the fixed arguments, the model, the run's configuration, then
 * the message after `--`. The instructions are the model's base instructions, from a file.
 */
export function execArguments(
  model: string,
  run: Pick<RunDirectory, "instructionsPath" | "workDirectory">,
  toolServer: ToolServerInput | null,
  message: string,
) {
  return [
    "exec",
    ...FIXED_ARGUMENTS,
    "-m",
    model,
    "-C",
    run.workDirectory,
    ...configurationArguments(run.instructionsPath, toolServer),
    "--",
    message,
  ];
}

/** The command line that prints what the model would receive, without calling a model. */
export function promptInputArguments(
  model: string,
  run: Pick<RunDirectory, "instructionsPath">,
  message: string,
) {
  return [
    "debug",
    "prompt-input",
    ...FEATURE_ARGUMENTS,
    ...CONFIGURATION_ARGUMENTS,
    "-c",
    'sandbox_mode="read-only"',
    "-c",
    `model=${tomlString(model)}`,
    ...configurationArguments(run.instructionsPath, null),
    message,
  ];
}

/** The variables a child process inherits. Every other variable of the parent, a secret included, stays with the parent. */
export const INHERITED_ENVIRONMENT = [
  "PATH",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TERM",
  "TMPDIR",
  "CODEX_HOME",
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
 * The environment of one Codex run: the allowlisted variables, and the run's empty home in place of
 * the user's, so no user skill or instruction file is read. `CODEX_HOME` is inherited, so authentication stays.
 */
export function codexEnvironment(run: Pick<RunDirectory, "homeDirectory">): NodeJS.ProcessEnv {
  return { ...inheritedEnvironment(process.env), HOME: run.homeDirectory };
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
