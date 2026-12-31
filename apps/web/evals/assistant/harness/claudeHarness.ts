import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

export const CLAUDE_CODE_VERSION = "2.1.358";

export const TOOL_SERVER_NAME = "prumod";

export const ASSISTANT_TOOL_PREFIX = `mcp__${TOOL_SERVER_NAME}__`;

export const DEFAULT_EVAL_MODEL = "claude-haiku-5-5";

export const EVAL_EFFORT = "medium";

export const TOOL_SERVER_PATH = fileURLToPath(new URL("./toolServer.ts", import.meta.url));

const ASSISTANT_TOOLS_ALLOWANCE = `mcp__${TOOL_SERVER_NAME}`;

export const FINGERPRINT_COVERAGE = [
  "Covered: the assistant's instructions; the Prumod tool definitions (name, description and JSON input schema); the sample turn inputs without and with sent context and for a comment-only turn; the text Claude Code puts around the instructions and its tool list, captured from a request to a local recording server, with the instructions replaced and the date, machine lines and build number normalised; the harness settings.",
  "Guarded, so a live run reads what the capture reads: every launch uses an allowlisted environment whose only parent secrets are the model provider's credentials, a new empty CLAUDE_CONFIG_DIR, no setting sources, no skills, no saved session, built-in tools removed, permission mode dontAsk, strict MCP configuration with only the Prumod server for trials and no server for the judge; a non-empty config directory or a surface that allows another tool stops the run before the process starts; a turn that offers another tool or answers as another model is invalid; the judge run treats any tool event or failed turn as unavailable.",
  "Not covered: the date and machine lines that Claude Code adds to the request (the capture replaces them with placeholders); the model's own behaviour; the provider endpoint behind ANTHROPIC_BASE_URL; administrator-managed Claude Code settings; the production AI SDK loop and the production model settings.",
].join(" ");

export const HARNESS_SETTINGS = {
  claudeCodeVersion: CLAUDE_CODE_VERSION,
  model: DEFAULT_EVAL_MODEL,
  effort: EVAL_EFFORT,
  toolServer: TOOL_SERVER_NAME,
  toolServerCommand: "/usr/bin/env -i EVAL_REQUEST_ID EVAL_TRACE_PATH <runtime> toolServer.ts",
  builtInTools: "removed",
  permissionMode: "dontAsk",
  settingSources: "none",
  userConfiguration: "isolated empty CLAUDE_CONFIG_DIR per run",
  environment: "allowlist",
  coverage: FINGERPRINT_COVERAGE,
};

export type HarnessConfigInput = {
  readonly instructions: string;
  readonly toolServer: { readonly requestId: string; readonly tracePath: string } | null;
};

export type McpServer = {
  readonly type: "stdio";
  readonly command: string;
  readonly args: readonly string[];
};

export type HarnessConfig = {
  readonly instructions: string;
  readonly builtInTools: string;
  readonly allowedTools: readonly string[];
  readonly permissionMode: string;
  readonly settingSources: string;
  readonly strictMcpConfig: boolean;
  readonly mcpServers: Readonly<Record<string, McpServer>>;
};

export function harnessConfigOf(input: HarnessConfigInput): HarnessConfig {
  const toolServer = input.toolServer;

  return {
    instructions: input.instructions,
    builtInTools: "",
    allowedTools: toolServer === null ? [] : [ASSISTANT_TOOLS_ALLOWANCE],
    permissionMode: "dontAsk",
    settingSources: "",
    strictMcpConfig: true,
    mcpServers:
      toolServer === null
        ? {}
        : {
            [TOOL_SERVER_NAME]: {
              type: "stdio",
              command: "/usr/bin/env",
              args: [
                "-i",
                `EVAL_REQUEST_ID=${toolServer.requestId}`,
                `EVAL_TRACE_PATH=${toolServer.tracePath}`,
                process.execPath,
                TOOL_SERVER_PATH,
              ],
            },
          },
  };
}

export function claudeArguments(config: HarnessConfig, model: string, message: string) {
  return [
    "--print",
    "--output-format",
    "stream-json",
    "--verbose",
    "--model",
    model,
    "--effort",
    EVAL_EFFORT,
    "--system-prompt",
    config.instructions,
    "--tools",
    config.builtInTools,
    "--permission-mode",
    config.permissionMode,
    "--setting-sources",
    config.settingSources,
    "--disable-slash-commands",
    "--no-session-persistence",
    ...(config.strictMcpConfig ? ["--strict-mcp-config"] : []),
    ...(Object.keys(config.mcpServers).length === 0
      ? []
      : ["--mcp-config", JSON.stringify({ mcpServers: config.mcpServers })]),
    ...(config.allowedTools.length === 0 ? [] : ["--allowedTools", ...config.allowedTools]),
    "--",
    message,
  ];
}

function toolServerProblems(server: McpServer): string[] {
  const { args } = server;

  const matches =
    server.type === "stdio" &&
    server.command === "/usr/bin/env" &&
    args.length === 5 &&
    args[0] === "-i" &&
    args[1]?.startsWith("EVAL_REQUEST_ID=") === true &&
    args[2]?.startsWith("EVAL_TRACE_PATH=") === true &&
    args[3] === process.execPath &&
    args[4] === TOOL_SERVER_PATH;

  return matches ? [] : ["o comando do servidor MCP não é o do harness isolado."];
}

function isolationProblems(config: HarnessConfig): string[] {
  return [
    ...(config.builtInTools === "" ? [] : ["as ferramentas incorporadas não estão removidas."]),
    ...(config.permissionMode === "dontAsk" ? [] : ["o modo de permissões não é dontAsk."]),
    ...(config.settingSources === "" ? [] : ["o harness carrega definições do utilizador."]),
    ...(config.strictMcpConfig ? [] : ["a configuração MCP não é estrita."]),
  ];
}

export function configSurfaceProblems(config: HarnessConfig): string[] {
  const servers = Object.entries(config.mcpServers);

  return [
    ...isolationProblems(config),
    ...(servers.length === 1 && servers[0]?.[0] === TOOL_SERVER_NAME
      ? []
      : ["o harness de um trial só pode ter o servidor MCP do Prumod."]),
    ...servers.flatMap(([, server]) => toolServerProblems(server)),
    ...(config.allowedTools.every((tool) => tool === ASSISTANT_TOOLS_ALLOWANCE)
      ? []
      : ["o harness de um trial só pode permitir as ferramentas do servidor do Prumod."]),
  ];
}

export function judgeSurfaceProblems(config: HarnessConfig): string[] {
  return [
    ...isolationProblems(config),
    ...(Object.keys(config.mcpServers).length === 0 ? [] : ["o juiz não pode ter servidores MCP."]),
    ...(config.allowedTools.length === 0 ? [] : ["o juiz não pode permitir ferramentas."]),
  ];
}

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
] as const;

export const PROVIDER_CREDENTIALS = [
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "CLAUDE_CODE_OAUTH_TOKEN",
] as const;

const PROVIDER_ENVIRONMENT = ["ANTHROPIC_BASE_URL", ...PROVIDER_CREDENTIALS] as const;

const FIXED_ENVIRONMENT = {
  DISABLE_AUTOUPDATER: "1",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  ENABLE_TOOL_SEARCH: "false",
};

const ALLOWED_ENVIRONMENT_NAMES = new Set<string>([
  ...INHERITED_ENVIRONMENT,
  ...PROVIDER_ENVIRONMENT,
  ...Object.keys(FIXED_ENVIRONMENT),
  "CLAUDE_CONFIG_DIR",
]);

function pickedEnvironment(
  names: readonly string[],
  source: NodeJS.ProcessEnv,
): Record<string, string> {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = source[name];

      return value === undefined ? [] : [[name, value] as const];
    }),
  );
}

export function inheritedEnvironment(source: NodeJS.ProcessEnv): Record<string, string> {
  return pickedEnvironment(INHERITED_ENVIRONMENT, source);
}

export function claudeEnvironment(
  configDirectory: string,
  source: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return {
    ...inheritedEnvironment(source),
    ...pickedEnvironment(PROVIDER_ENVIRONMENT, source),
    ...FIXED_ENVIRONMENT,
    CLAUDE_CONFIG_DIR: configDirectory,
  };
}

export function hasProviderCredential(source: NodeJS.ProcessEnv = process.env) {
  return PROVIDER_CREDENTIALS.some((name) => (source[name] ?? "") !== "");
}

export function newRunDirectory(prefix: string) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  const configDirectory = join(directory, "config");

  mkdirSync(configDirectory);

  return { directory, configDirectory };
}

function namesIn(directory: string): string[] | null {
  try {
    return readdirSync(directory);
  } catch {
    return null;
  }
}

export function launchProblems(
  environment: NodeJS.ProcessEnv,
  config: HarnessConfig,
  configDirectory: string,
): string[] {
  const names = namesIn(configDirectory);

  const unexpectedKeys = Object.keys(environment).filter(
    (key) => !ALLOWED_ENVIRONMENT_NAMES.has(key),
  );

  return [
    ...(names === null
      ? ["não consigo listar a pasta de configuração vazia do harness."]
      : names.length === 0
        ? []
        : ["a pasta de configuração do harness não está vazia."]),
    ...(unexpectedKeys.length === 0
      ? []
      : [
          `o ambiente do harness tem variáveis fora da lista permitida: ${unexpectedKeys.join(", ")}.`,
        ]),
    ...(environment.CLAUDE_CONFIG_DIR === configDirectory
      ? []
      : ["o CLAUDE_CONFIG_DIR não é a pasta de configuração isolada do harness."]),
    ...(Object.keys(config.mcpServers).length === 0
      ? judgeSurfaceProblems(config)
      : configSurfaceProblems(config)),
  ];
}

export function assertLaunchAllowed(
  environment: NodeJS.ProcessEnv,
  config: HarnessConfig,
  configDirectory: string,
) {
  const problems = launchProblems(environment, config, configDirectory);

  if (problems.length > 0) throw new Error(problems.join("\n"));
}

export type ChildRun = {
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly stdout: string;
};

function killGroup(pid: number | undefined) {
  if (pid === undefined) return;

  try {
    process.kill(-pid, "SIGKILL");
  } catch {}
}

function spawnProcess(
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

export function runChild(
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly env: NodeJS.ProcessEnv;
    readonly timeoutMs: number;
  },
): Promise<ChildRun> {
  if (basename(command) === "claude") {
    throw new Error("O Claude Code arranca por runClaude, que verifica o harness antes.");
  }

  return spawnProcess(command, args, options);
}

export function runClaude(options: {
  readonly model: string;
  readonly message: string;
  readonly cwd: string;
  readonly configDirectory: string;
  readonly config: HarnessConfig;
  readonly timeoutMs: number;
}): Promise<ChildRun> {
  const environment = claudeEnvironment(options.configDirectory);

  assertLaunchAllowed(environment, options.config, options.configDirectory);

  return spawnProcess("claude", claudeArguments(options.config, options.model, options.message), {
    cwd: options.cwd,
    env: environment,
    timeoutMs: options.timeoutMs,
  });
}

export function installedClaudeCodeVersion() {
  const result = spawnSync("claude", ["--version"], {
    env: { ...inheritedEnvironment(process.env), DISABLE_AUTOUPDATER: "1" },
    encoding: "utf8",
  });

  return /\d+\.\d+\.\d+/.exec(`${result.stdout ?? ""}\n${result.stderr ?? ""}`)?.[0] ?? null;
}
