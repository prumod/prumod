// How the evaluation runs a model: the Codex CLI, pinned to one version, as a headless agent whose
// only tools are the assistant's (served by toolServer.ts). The settings here are the harness that the
// fingerprint covers: change one and the committed report no longer matches (design «Assistant
// evaluation», Reports and gate).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
 * The runtime that runs the tool server, as an absolute path (the server starts under `env -i`, with no PATH):
 * the one running this code when it is Bun (the runner), else the first `bun` on the PATH (a test under Node).
 */
export const bunCommand = () =>
  process.versions.bun === undefined
    ? ((process.env.PATH ?? "")
        .split(":")
        .map((directory) => join(directory, "bun"))
        .find((candidate) => existsSync(candidate)) ?? "bun")
    : process.execPath;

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
  // The login is read from the file store in a run (user configuration is ignored), so the probes read it there too.
  'cli_auth_credentials_store="file"',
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

/**
 * What the fingerprint covers of what a live run sends, and what it does not. It is part of the fingerprint,
 * so a change to this statement is a change to the harness.
 */
export const FINGERPRINT_COVERAGE = [
  "Covered: the assistant's instructions; the tool list the Prumod MCP server returns on tools/list (name, description, input schema), read by starting the server and doing the handshake; the system text and tool list that `codex debug prompt-input` prints for an empty CODEX_HOME with the run's configuration, normalised; the harness settings.",
  "Not covered: `codex debug prompt-input` is not the `codex exec` path, and prints MCP tools only as a deferred namespace, so the way the CLI shows the Prumod tools to the model is not captured; the current date, time zone, shell and directory that a live run reads from the host (the capture replaces them with placeholders); what the logged-in account adds (the empty-home capture lists the CLI's default model catalogue in the `spawn_agent` description, and a live run lists the account's); the model's own behaviour.",
].join(" ");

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
  captureHome: "empty CODEX_HOME, no login and no user configuration",
  coverage: FINGERPRINT_COVERAGE,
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
    bunCommand(),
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

/**
 * The command line that prints what the model would receive, without calling a model. It takes the run's
 * configuration, the Prumod server's included, so the printed input is the live run's as far as this command goes.
 */
export function promptInputArguments(
  model: string,
  run: Pick<RunDirectory, "instructionsPath">,
  toolServer: ToolServerInput | null,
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
    ...configurationArguments(run.instructionsPath, toolServer),
    message,
  ];
}

/** `codex login status` with the run's configuration, so it reads the login the run reads. */
export const LOGIN_STATUS_ARGUMENTS: readonly string[] = [
  "login",
  "status",
  ...CONFIGURATION_ARGUMENTS,
];

/** `codex debug models` with the run's configuration and features. */
export const MODELS_ARGUMENTS: readonly string[] = [
  "debug",
  "models",
  ...FEATURE_ARGUMENTS,
  ...CONFIGURATION_ARGUMENTS,
];

/** `codex mcp list` with the run's configuration and the tool server's overrides (none for the judge). */
export function mcpListArguments(toolServer: ToolServerInput | null) {
  return [
    "mcp",
    "list",
    "--json",
    ...CONFIGURATION_ARGUMENTS,
    ...(toolServer === null ? [] : toolServerOverrides(toolServer).flatMap((o) => ["-c", o])),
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

    // Collected as Buffers and decoded once: a character split across two chunks stays whole.
    const chunks: Buffer[] = [];
    const stdout = () => Buffer.concat(chunks).toString("utf8");
    let timedOut = false;

    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));

    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child.pid);
    }, options.timeoutMs);

    child.on("exit", () => killGroup(child.pid));

    child.on("error", () => {
      clearTimeout(timer);
      resolve({ exitCode: null, timedOut, stdout: stdout() });
    });

    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, timedOut, stdout: stdout() });
    });
  });
}

const PROBE_TIMEOUT_MS = 120_000;

/**
 * Runs one Codex command that is not a trial (a probe) in a new run directory, with the run's environment.
 * `codexHome` replaces the inherited `CODEX_HOME`: `empty` is a new empty folder (no login, no user
 * configuration, nothing private), `inherited` is the operator's own, whose login the command needs.
 */
export async function runProbe(args: readonly string[], codexHome: "empty" | "inherited") {
  const run = newRunDirectory("prumod-probe-", "");
  const empty = join(run.directory, "codex-home");

  mkdirSync(empty);

  try {
    return await runChild("codex", args, {
      cwd: run.workDirectory,
      env:
        codexHome === "empty"
          ? { ...codexEnvironment(run), CODEX_HOME: empty }
          : codexEnvironment(run),
      timeoutMs: PROBE_TIMEOUT_MS,
    });
  } finally {
    rmSync(run.directory, { recursive: true, force: true });
  }
}

/** The version of the installed Codex binary, from `codex --version`; null when it prints none. */
export async function installedCodexVersion() {
  const child = await runProbe(["--version"], "empty");

  return /\d+\.\d+\.\d+/.exec(child.stdout)?.[0] ?? null;
}
