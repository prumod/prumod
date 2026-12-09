// How the evaluation runs a model: the Codex CLI, pinned to one version, as a headless agent whose
// only tools are the assistant's (served by toolServer.ts). The settings here are the harness that the
// fingerprint covers: change one and the committed report no longer matches (design «Assistant
// evaluation», Reports and gate).
import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Exception } from "@prumod/shared/model";

/**
 * The environment variable the operator sets to `confirmed` to say the Codex login is a free ChatGPT account.
 * The Codex CLI does not show the account's plan (`codex login status`, `codex debug models` and
 * `codex doctor` print none), so the evaluation does not check it: this acknowledgement is the guard.
 */
export const FREE_ACCOUNT_VARIABLE = "PRUMOD_EVAL_FREE_ACCOUNT";

/** The operator has not confirmed that the account is a free one: the run would spend an account's quota the evaluation cannot identify. */
export class FreeAccountNotConfirmed extends Exception("FreeAccountNotConfirmed")<{
  message: string;
}> {
  constructor() {
    super({
      message: `A avaliação não confirma o plano da conta (o Codex não o mostra): define ${FREE_ACCOUNT_VARIABLE}=confirmed para dizer que o login é de uma conta ChatGPT gratuita.`,
    });
  }
}

/** `CODEX_HOME` is not set: the evaluation needs the folder that holds the Codex login, and it has no default. */
export class CodexHomeNotSet extends Exception("CodexHomeNotSet")<{ message: string }> {
  constructor() {
    super({
      message: "A variável CODEX_HOME não está definida: aponta para a pasta com o login do Codex.",
    });
  }
}

/** `CODEX_HOME` holds a global instruction or configuration file: a live run and the probes would read what the fingerprint does not cover. */
export class CodexHomeHasUserInput extends Exception("CodexHomeHasUserInput")<{
  message: string;
}> {
  constructor(names: readonly string[]) {
    super({
      message: `A pasta CODEX_HOME tem ${names.join(", ")}: uma instrução global ou um ficheiro de configuração muda o que o modelo recebe e o que as sondas leem, e a impressão digital não o cobre. Usa uma pasta só com o login.`,
    });
  }
}

/** The folder cannot be listed (it is missing, or it has no read permission): what it holds is unknown, so no run starts from it. */
export class CodexHomeUnreadable extends Exception("CodexHomeUnreadable")<{ message: string }> {
  constructor(directory: string) {
    super({
      message: `Não consigo listar ${directory}: sem saber o que a pasta tem, o Codex não arranca a partir dela.`,
    });
  }
}

/** The machine has a system or managed Codex configuration, which every run would load and the fingerprint does not hold. */
export class CodexSystemConfigPresent extends Exception("CodexSystemConfigPresent")<{
  message: string;
}> {
  constructor(names: readonly string[]) {
    super({
      message: `A configuração do sistema do Codex (${names.join(", ")}) muda o que o modelo recebe, por exemplo o esforço de raciocínio, e a impressão digital não a cobre. Remove-a, ou corre a avaliação noutra máquina.`,
    });
  }
}

/** The folder of the system and managed Codex configuration on Linux. */
export const SYSTEM_CONFIG_DIRECTORY = "/etc/codex";

/** The files there that the live Codex loads: the system configuration, the managed one and the admin requirements. */
const SYSTEM_CONFIG_FILES = ["config.toml", "managed_config.toml", "requirements.toml"];

/** The entries of `CODEX_HOME` that carry what the user told Codex: instructions, configuration and hooks. */
const isUserInputEntry = (name: string) =>
  ["AGENTS.md", "AGENTS.override.md", "config.toml", "hooks.json"].includes(name) ||
  name.endsWith(".config.toml");

/** The names in a folder, or null when it cannot be listed. A folder that cannot be listed is never read as empty. */
function namesIn(directory: string): string[] | null {
  try {
    return readdirSync(directory);
  } catch {
    return null;
  }
}

/**
 * What stands between a Codex process and the account's quota: the operator's acknowledgement that the
 * account is free, and the folder with the login. Null when both are there.
 */
export function accountProblem(
  environment: NodeJS.ProcessEnv = process.env,
): FreeAccountNotConfirmed | CodexHomeNotSet | null {
  if (environment[FREE_ACCOUNT_VARIABLE] !== "confirmed") return new FreeAccountNotConfirmed();

  return (environment.CODEX_HOME ?? "") === "" ? new CodexHomeNotSet() : null;
}

/**
 * Why a Codex process may not start with the account's login now; null when it may. Besides the account
 * (`accountProblem`) it checks, by listing the folders, that `CODEX_HOME` holds none of the user's instruction,
 * configuration or hook files (names only, never contents), and that the machine has no system or managed
 * Codex configuration: the live run loads both and the fingerprint covers neither (only `exec` takes
 * `--ignore-user-config`, so the probes get their isolation from the home). It fails closed: a folder that
 * cannot be listed is an error, not an empty folder. Every function that starts Codex with the login
 * (`runCodex`, `runProbe` with the inherited home) calls it at each launch, so a file that appears after
 * the preflight stops the next process.
 */
export function launchProblem(
  environment: NodeJS.ProcessEnv = process.env,
  systemDirectory: string = SYSTEM_CONFIG_DIRECTORY,
):
  | FreeAccountNotConfirmed
  | CodexHomeNotSet
  | CodexHomeUnreadable
  | CodexHomeHasUserInput
  | CodexSystemConfigPresent
  | null {
  const account = accountProblem(environment);

  if (account !== null) return account;

  const home = environment.CODEX_HOME ?? "";
  const homeNames = namesIn(home);

  if (homeNames === null) return new CodexHomeUnreadable(home);

  const userInput = homeNames.filter(isUserInputEntry);

  if (userInput.length > 0) return new CodexHomeHasUserInput(userInput);

  // A system folder that does not exist is the normal case; one that exists and cannot be listed is not.
  const systemNames = existsSync(systemDirectory) ? namesIn(systemDirectory) : [];

  if (systemNames === null) return new CodexHomeUnreadable(systemDirectory);

  const system = systemNames.filter((name) => SYSTEM_CONFIG_FILES.includes(name));

  return system.length > 0 ? new CodexSystemConfigPresent(system) : null;
}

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
  // The pinned Codex documents that `[agents] enabled = false` beats the model's own choice of the
  // collaboration tools (`spawn_agent`, `list_agents`), and a run mentions none of the account's models.
  "agents.enabled=false",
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
 * What only the judge turns off besides: the other collaboration version and Code Mode, the built-ins a
 * model can use without an event the CLI reports (`list_agents` and a standalone Code Mode cell have no
 * JSONL item). The judge needs no tool, so nothing is lost; a trial keeps Code Mode, which may carry its MCP calls.
 */
export const JUDGE_DISABLED_FEATURES = ["multi_agent_v2", "code_mode", "code_mode_only"] as const;

const JUDGE_ARGUMENTS = JUDGE_DISABLED_FEATURES.flatMap((feature) => ["--disable", feature]);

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
  "Guarded, so a live run reads what the capture reads: at every launch a run refuses a CODEX_HOME that holds a global instruction file (AGENTS.md, AGENTS.override.md), a configuration file or hooks, a CODEX_HOME that cannot be listed, and a machine that has a system or managed Codex configuration (config.toml, managed_config.toml or requirements.toml in /etc/codex), since such a file can set, for one, the reasoning effort and the hash does not hold it; sub-agents are off (`agents.enabled=false`), so the account's model catalogue is not listed to the model; and a judge's tool surface is read before a run (`codex debug prompt-input` with the judge's flags) and must list no Code Mode or collaboration tool.",
  "Not covered: `codex debug prompt-input` is not the `codex exec` path, and prints MCP tools only as a deferred namespace, so the way the CLI shows the Prumod tools to the model is not captured; the current date, time zone, shell and directory that a live run reads from the host (the capture replaces them with placeholders, and the model sees the host's date next to the fictional one); what else the logged-in account adds, which includes a configuration the CLI loads from the account itself (a managed bundle) that no file in a folder shows; the paths above are the Codex documentation's and have not been checked against the binary; the model's own behaviour.",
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
  judgeArguments: JUDGE_ARGUMENTS.join(" "),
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
export type ToolServerInput = {
  readonly requestId: string;
  readonly tracePath: string;
  /**
   * Only the learning test sets it: the server then wraps each result with this per-run value, so a reply
   * that holds it shows the result reached the model. An evaluation run leaves it out, and its command is unchanged.
   */
  readonly resultNonce?: string;
};

/** The configuration overrides that start the tool server with an empty environment: only the two eval variables reach it. */
export function toolServerOverrides(toolServer: ToolServerInput) {
  const args = [
    "-i",
    `EVAL_REQUEST_ID=${toolServer.requestId}`,
    `EVAL_TRACE_PATH=${toolServer.tracePath}`,
    ...(toolServer.resultNonce === undefined
      ? []
      : [`EVAL_RESULT_NONCE=${toolServer.resultNonce}`]),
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
    // No tool server means the judge: it gets no built-in agent or Code Mode tool either.
    ...(toolServer === null ? JUDGE_ARGUMENTS : []),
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
    // No tool server means the judge: its surface is the one `execArguments` gives it.
    ...(toolServer === null ? JUDGE_ARGUMENTS : []),
    ...CONFIGURATION_ARGUMENTS,
    "-c",
    'sandbox_mode="read-only"',
    "-c",
    `model=${tomlString(model)}`,
    ...configurationArguments(run.instructionsPath, toolServer),
    message,
  ];
}

/**
 * `codex login status` with the run's configuration, so it reads the login the run reads. Only `exec` takes
 * `--ignore-user-config` (checked with `codex <command> --help`), so the probes get the same isolation
 * from the home: a run refuses a CODEX_HOME that holds a configuration file (`launchProblem`).
 */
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

/**
 * `codex mcp list` with the run's configuration, features and the tool server's overrides (none for the
 * judge), read from the run's own CODEX_HOME, so it lists what a run loads there (a managed login's
 * connector included).
 */
export function mcpListArguments(toolServer: ToolServerInput | null) {
  return [
    "mcp",
    "list",
    "--json",
    ...FEATURE_ARGUMENTS,
    // No tool server means the judge: it lists with the judge's extra disables, as `execArguments` runs it.
    ...(toolServer === null ? JUDGE_ARGUMENTS : []),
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

/**
 * What one child process did: its exit code (null when a signal ended it), whether the timeout ended it, and
 * its stdout and stderr. `codex login status` prints its answer on stderr, so the caller may need both.
 */
export type ChildRun = {
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly stdout: string;
  readonly stderr: string;
  /** Why the process could not start or was lost, when it was; null otherwise. */
  readonly spawnError: string | null;
};

/** Whether a child ended by itself with exit 0: a probe's output counts only then. */
export const succeeded = (child: ChildRun) =>
  child.exitCode === 0 && !child.timedOut && child.spawnError === null;

/** Ends a child's whole process group, so a background process it started does not outlive the run. */
function killGroup(pid: number | undefined) {
  if (pid === undefined) return;

  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // The group has already ended, which is what killing it was for.
  }
}

/** What a stream has produced, as text: chunks are kept as Buffers (never replaced in place) and decoded once, so a character split across two chunks stays whole. */
function collector(stream: Readable) {
  let chunks: readonly Buffer[] = [];

  stream.on("data", (chunk: Buffer) => {
    chunks = [...chunks, chunk];
  });

  return () => Buffer.concat(chunks).toString("utf8");
}

type ChildOptions = {
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
};

/**
 * Runs a command as the leader of its own process group, with its stdout and stderr collected. When the
 * timeout passes, or when the command has exited, the group is killed, so no child it started outlives the run.
 */
function spawnProcess(
  command: string,
  args: readonly string[],
  options: ChildOptions,
): Promise<ChildRun> {
  return new Promise((resolve) => {
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdout = collector(child.stdout);
    const stderr = collector(child.stderr);
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child.pid);
    }, options.timeoutMs);

    child.on("exit", () => killGroup(child.pid));

    const finish = (exitCode: number | null, spawnError: string | null) => {
      clearTimeout(timer);
      resolve({ exitCode, timedOut, stdout: stdout(), stderr: stderr(), spawnError });
    };

    child.on("error", (error) => finish(null, error.message));
    child.on("close", (exitCode) => finish(exitCode, null));
  });
}

/** Runs any command but Codex, which starts only through `runCodex` and `runProbe`, where the account is checked. */
export function runChild(command: string, args: readonly string[], options: ChildOptions) {
  if (basename(command) === "codex") {
    throw new Error("Codex starts through runCodex or runProbe, which check the account first.");
  }

  return spawnProcess(command, args, options);
}

/**
 * Runs Codex with the account's login, in a run's directory and environment (the inherited `CODEX_HOME`).
 * It refuses before any process starts, at every launch, when `launchProblem` finds one: no acknowledgement
 * of the free account, no `CODEX_HOME`, a home that cannot be listed or holds the user's files, or a system
 * configuration. A trial, the judge and the learning test all start here, so none can reach a model unguarded.
 */
export function runCodex(args: readonly string[], run: RunDirectory, timeoutMs: number) {
  const problem = launchProblem();

  if (problem !== null) throw new Error(problem.message);

  return spawnProcess("codex", args, {
    cwd: run.workDirectory,
    env: codexEnvironment(run),
    timeoutMs,
  });
}

const PROBE_TIMEOUT_MS = 120_000;

/**
 * The Codex commands that run in an empty `CODEX_HOME`: they print the binary's version, or the input a
 * run would send, and call no model. With no login in that home they cannot spend an account's quota,
 * so the capture (`eval:assistant:capture`) runs them without the acknowledgement; any other command needs it.
 */
const LOCAL_COMMANDS = [["--version"], ["debug", "prompt-input"]];

const isLocalCommand = (args: readonly string[]) =>
  LOCAL_COMMANDS.some((command) => command.every((word, index) => args[index] === word));

/**
 * Runs one Codex command that is not a trial (a probe) in a new run directory, with the run's environment.
 * `codexHome` replaces the inherited `CODEX_HOME`: `empty` is a new empty folder (no login, no user
 * configuration, nothing private) and takes only a local command; `inherited` is the operator's own, whose
 * login the command needs, and it passes the same `launchProblem` check as a trial, at each call.
 */
export async function runProbe(args: readonly string[], codexHome: "empty" | "inherited") {
  if (codexHome === "empty" && !isLocalCommand(args)) {
    throw new Error("An empty CODEX_HOME takes only `--version` and `debug prompt-input`.");
  }

  const problem = codexHome === "inherited" ? launchProblem() : null;

  if (problem !== null) throw new Error(problem.message);

  const run = newRunDirectory("prumod-probe-", "");
  const empty = join(run.directory, "codex-home");

  mkdirSync(empty);

  try {
    return await spawnProcess("codex", args, {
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
