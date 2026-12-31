import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

export const OPENCODE_VERSION = "2.7.0";

export const AGENT_NAME = "cairn-eval";

export const TOOL_SERVER_NAME = "prumod";

export const DEFAULT_EVAL_MODEL = "opencode/deepseek-v4.1-flash-free";

export const TOOL_SERVER_PATH = fileURLToPath(new URL("./toolServer.ts", import.meta.url));

export const FINGERPRINT_COVERAGE = [
  "Covered: the assistant's instructions; the Prumod tool definitions (name, description and JSON input schema); the sample turn inputs without and with sent context and for a comment-only turn; the OpenCode system text and tool list captured from a request to a local recording server, with the instructions replaced and the date and directories normalised; the harness settings.",
  "Guarded, so a live run reads what the capture reads: every launch uses an allowlisted environment with no parent secret, a new empty XDG_CONFIG_HOME, Claude Code compatibility off, share disabled, built-in tools denied, only the Prumod MCP server for trials and no server or tool allowance for the judge; a non-empty config directory or a surface that allows another tool stops the run before the process starts; the judge run treats any tool event or failed turn as unavailable.",
  "Not covered: the date, directories and environment block that OpenCode adds to the system text (the capture replaces them with placeholders); the model's own behaviour; what OpenCode reads outside the empty config directory; the production AI SDK loop and the production model.",
].join(" ");

export const HARNESS_SETTINGS = {
  opencodeVersion: OPENCODE_VERSION,
  model: DEFAULT_EVAL_MODEL,
  agent: AGENT_NAME,
  toolServer: TOOL_SERVER_NAME,
  toolServerCommand: "/usr/bin/env -i EVAL_REQUEST_ID EVAL_TRACE_PATH <runtime> toolServer.ts",
  builtInTools: "denied",
  claudeCodeCompatibility: "disabled",
  userConfiguration: "isolated empty XDG_CONFIG_HOME per run",
  environment: "allowlist",
  share: "disabled",
  coverage: FINGERPRINT_COVERAGE,
};

export type HarnessConfigInput = {
  readonly instructions: string;
  readonly toolServer: { readonly requestId: string; readonly tracePath: string } | null;
  readonly providerBaseURL?: string;
};

export function harnessConfigOf(input: HarnessConfigInput) {
  const toolServer = input.toolServer;

  const permission: Readonly<Record<string, string>> =
    toolServer === null ? { "*": "deny" } : { "*": "deny", [`${TOOL_SERVER_NAME}_*`]: "allow" };

  return {
    $schema: "https://opencode.ai/config.json",
    share: "disabled",
    permission,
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

export type HarnessConfig = ReturnType<typeof harnessConfigOf>;

export type SurfaceConfig = {
  readonly share?: string;
  readonly permission?: Readonly<Record<string, string>>;
  readonly mcp?: Readonly<
    Record<
      string,
      { readonly type?: string; readonly enabled?: boolean; readonly command?: readonly string[] }
    >
  >;
  readonly provider?: unknown;
};

function toolServerCommandProblems(command: readonly string[] | undefined): string[] {
  const expectedPrefix = ["/usr/bin/env", "-i"];

  if (command === undefined) return ["o servidor MCP não tem comando."];

  const prefixMatches = expectedPrefix.every((word, index) => command[index] === word);
  const requestId = command.some((word) => word.startsWith("EVAL_REQUEST_ID="));
  const tracePath = command.some((word) => word.startsWith("EVAL_TRACE_PATH="));

  const tailMatches =
    command.length === expectedPrefix.length + 4 &&
    command[expectedPrefix.length + 2] === process.execPath &&
    command[expectedPrefix.length + 3] === TOOL_SERVER_PATH;

  return prefixMatches && requestId && tracePath && tailMatches
    ? []
    : ["o comando do servidor MCP não é o do harness isolado."];
}

export function configSurfaceProblems(
  config: SurfaceConfig,
  options: { readonly allowProviderBaseURL?: boolean } = {},
): string[] {
  const permission = config.permission ?? {};

  const allows = Object.entries(permission).filter(
    ([key, value]) => key !== "*" && value !== "deny",
  );

  const deniedAll = permission["*"] === "deny";
  const mcpEntries = Object.entries(config.mcp ?? {});
  const hasToolServer = config.mcp !== undefined;
  const allowedAllow = `${TOOL_SERVER_NAME}_*`;

  const mcpProblems = hasToolServer
    ? [
        ...(mcpEntries.length === 1 && mcpEntries[0]?.[0] === TOOL_SERVER_NAME
          ? []
          : ["o harness de um trial só pode ter o servidor MCP do Prumod."]),
        ...mcpEntries.flatMap(([, server]) => [
          ...(server.type === "local" && server.enabled === true
            ? []
            : ["o servidor MCP do Prumod não está ativo e local."]),
          ...toolServerCommandProblems(server.command),
        ]),
        ...(allows.every(([key, value]) => key === allowedAllow && value === "allow")
          ? []
          : ["o harness de um trial só pode permitir as ferramentas do servidor do Prumod."]),
      ]
    : [
        ...(mcpEntries.length === 0 ? [] : ["o juiz não pode ter servidores MCP."]),
        ...(allows.length === 0
          ? []
          : ["o juiz não pode permitir ferramentas além de as desativar todas."]),
      ];

  const providerProblems =
    config.provider === undefined
      ? []
      : options.allowProviderBaseURL === true
        ? []
        : ["a configuração do harness não pode trocar o fornecedor do modelo."];

  return [
    ...(config.share === "disabled" ? [] : ["a partilha não está desativada."]),
    ...(deniedAll ? [] : ["as ferramentas incorporadas não estão todas desativadas."]),
    ...mcpProblems,
    ...providerProblems,
  ];
}

export function judgeSurfaceProblems(config: SurfaceConfig): string[] {
  const permission = config.permission ?? {};

  const allows = Object.entries(permission).filter(
    ([key, value]) => key !== "*" && value !== "deny",
  );

  return [
    ...(config.mcp === undefined ? [] : ["o juiz não pode ter servidores MCP."]),
    ...(permission["*"] === "deny" ? [] : ["o juiz não tem todas as ferramentas desativadas."]),
    ...(allows.length === 0 ? [] : ["o juiz permite ferramentas além de as desativar todas."]),
    ...(config.share === "disabled" ? [] : ["a partilha não está desativada."]),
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
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
] as const;

const ENVIRONMENT_OVERRIDES = [
  "XDG_CONFIG_HOME",
  "OPENCODE_DISABLE_CLAUDE_CODE",
  "OPENCODE_CONFIG_CONTENT",
] as const;

const ALLOWED_ENVIRONMENT_NAMES = new Set<string>([
  ...INHERITED_ENVIRONMENT,
  ...ENVIRONMENT_OVERRIDES,
]);

export function inheritedEnvironment(source: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    INHERITED_ENVIRONMENT.flatMap((name) => {
      const value = source[name];

      return value === undefined ? [] : [[name, value] as const];
    }),
  );
}

export function opencodeEnvironment(
  configDirectory: string,
  config: HarnessConfig,
): NodeJS.ProcessEnv {
  return {
    ...inheritedEnvironment(process.env),
    XDG_CONFIG_HOME: configDirectory,
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
  };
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
  options: { readonly allowProviderBaseURL?: boolean } = {},
): string[] {
  const names = namesIn(configDirectory);

  const unexpectedKeys = Object.keys(environment).filter(
    (key) => !ALLOWED_ENVIRONMENT_NAMES.has(key),
  );

  let embeddedConfigMatches = false;

  try {
    embeddedConfigMatches =
      JSON.stringify(JSON.parse(environment.OPENCODE_CONFIG_CONTENT ?? "")) ===
      JSON.stringify(config);
  } catch {
    embeddedConfigMatches = false;
  }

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
    ...(environment.XDG_CONFIG_HOME === configDirectory
      ? []
      : ["o XDG_CONFIG_HOME não é a pasta de configuração isolada do harness."]),
    ...(environment.OPENCODE_DISABLE_CLAUDE_CODE === "1"
      ? []
      : ["a compatibilidade com Claude Code não está desativada."]),
    ...(embeddedConfigMatches
      ? []
      : ["a configuração em OPENCODE_CONFIG_CONTENT não é a configuração do harness."]),
    ...configSurfaceProblems(config, options),
  ];
}

export function assertLaunchAllowed(
  environment: NodeJS.ProcessEnv,
  config: HarnessConfig,
  configDirectory: string,
  options: { readonly allowProviderBaseURL?: boolean } = {},
) {
  const problems = launchProblems(environment, config, configDirectory, options);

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
  if (basename(command) === "opencode") {
    throw new Error("O OpenCode arranca por runOpenCode, que verifica o harness antes.");
  }

  return spawnProcess(command, args, options);
}

export function runOpenCode(options: {
  readonly args: readonly string[];
  readonly cwd: string;
  readonly configDirectory: string;
  readonly config: HarnessConfig;
  readonly timeoutMs: number;
}): Promise<ChildRun> {
  const environment = opencodeEnvironment(options.configDirectory, options.config);

  assertLaunchAllowed(environment, options.config, options.configDirectory);

  return spawnProcess("opencode", options.args, {
    cwd: options.cwd,
    env: environment,
    timeoutMs: options.timeoutMs,
  });
}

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

export function installedOpenCodeVersion() {
  const result = spawnSync("opencode", ["--version"], {
    env: inheritedEnvironment(process.env),
    encoding: "utf8",
  });

  return /\d+\.\d+\.\d+/.exec(`${result.stdout ?? ""}\n${result.stderr ?? ""}`)?.[0] ?? null;
}
