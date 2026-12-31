import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  assertLaunchAllowed,
  CLAUDE_CODE_VERSION,
  claudeArguments,
  claudeEnvironment,
  harnessConfigOf,
  installedClaudeCodeVersion,
  newRunDirectory,
  TOOL_SERVER_PATH,
} from "./claudeHarness.js";

export const CAPTURE_PATH = join(import.meta.dirname, "claude-capture.json");

const CAPTURE_TIMEOUT_MS = 120_000;

const CAPTURE_MESSAGE = "captura do harness";

const textSchema = z.union([
  z.string(),
  z
    .array(z.object({ text: z.string() }).passthrough())
    .transform((blocks) => blocks.map((block) => block.text).join("\n")),
]);

const capturedRequestSchema = z.object({
  system: textSchema,
  messages: z.array(z.object({ role: z.string(), content: textSchema })),
  tools: z.array(z.unknown()).optional(),
});

type CapturedRequest = z.infer<typeof capturedRequestSchema>;

const captureFileSchema = z.object({
  claudeCodeVersion: z.string(),
  model: z.string(),
  systemText: z.string(),
  tools: z.array(z.string()),
});

export type ClaudeCapture = z.infer<typeof captureFileSchema>;

export function normaliseSurface(text: string) {
  return text
    .replace(/Today's date is [^\n<]*/g, "Today's date is <data>.")
    .replace(/Primary working directory: .*/g, "Primary working directory: <diretório>")
    .replace(/Is a git repository: .*/g, "Is a git repository: <git>")
    .replace(/Platform: .*/g, "Platform: <plataforma>")
    .replace(/Shell: .*/g, "Shell: <shell>")
    .replace(/OS Version: .*/g, "OS Version: <versão>")
    .replace(/cc_version=[^;]*;/g, "cc_version=<build>;")
    .replace(/<total_tokens>[^<]*<\/total_tokens>/g, "<total_tokens><n></total_tokens>");
}

export function residualOf(systemText: string, instructions: string) {
  if (!systemText.includes(instructions)) {
    throw new Error("The captured system text does not contain the assistant's instructions.");
  }

  return normaliseSurface(systemText.replace(instructions, "<instruções>"));
}

export function captureProblems(capture: ClaudeCapture, instructions: string): string[] {
  return [
    ...(capture.claudeCodeVersion === CLAUDE_CODE_VERSION
      ? []
      : [
          `A captura é do Claude Code ${capture.claudeCodeVersion}, não de ${CLAUDE_CODE_VERSION}.`,
        ]),
    ...(capture.systemText.includes(instructions)
      ? ["O texto do sistema capturado ainda contém as instruções."]
      : []),
    ...(capture.systemText.includes(TOOL_SERVER_PATH)
      ? ["O texto do sistema capturado contém um caminho do harness."]
      : []),
    ...(capture.tools.length === 0
      ? []
      : ["O harness capturado oferece ferramentas incorporadas ao modelo."]),
  ];
}

function recordingServer(bodies: string[]) {
  return createServer((request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      bodies.push(Buffer.concat(chunks).toString("utf8"));
      response.writeHead(400, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          type: "error",
          error: { type: "invalid_request_error", message: "capture: no model is called" },
        }),
      );
    });
  });
}

function surfaceTextOf(request: CapturedRequest) {
  return [
    request.system,
    ...request.messages.map((entry) => entry.content.replace(CAPTURE_MESSAGE, "<mensagem>")),
  ].join("\n");
}

function assistantRequestOf(bodies: readonly string[], instructions: string) {
  return bodies
    .flatMap((body) => {
      if (body === "") return [];

      const parsed = capturedRequestSchema.safeParse(JSON.parse(body));

      return parsed.success ? [parsed.data] : [];
    })
    .find((request) => request.system.includes(instructions));
}

async function waitFor<T>(read: () => T | undefined, timeoutMs: number): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    const found = read();

    if (found !== undefined || Date.now() > deadline) return found;

    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

export async function captureClaudeSurface(
  instructions: string,
  model: string,
): Promise<ClaudeCapture> {
  const installed = installedClaudeCodeVersion();

  if (installed !== CLAUDE_CODE_VERSION) {
    throw new Error(
      `The installed Claude Code is ${installed ?? "unknown"}; the capture is for ${CLAUDE_CODE_VERSION}.`,
    );
  }

  const bodies: string[] = [];
  const server = recordingServer(bodies);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));

  // SAFETY: the server listens on a TCP port, so its address is an AddressInfo.
  const { port } = server.address() as AddressInfo;
  const { directory, configDirectory } = newRunDirectory("prumod-capture-");
  const config = harnessConfigOf({ instructions, toolServer: null });

  const environment = claudeEnvironment(configDirectory, {
    ...process.env,
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
    ANTHROPIC_AUTH_TOKEN: "captura",
    ANTHROPIC_API_KEY: undefined,
    CLAUDE_CODE_OAUTH_TOKEN: undefined,
  });

  assertLaunchAllowed(environment, config, configDirectory);

  const child = spawn("claude", claudeArguments(config, model, CAPTURE_MESSAGE), {
    cwd: directory,
    env: environment,
    detached: true,
    stdio: ["ignore", "ignore", "ignore"],
  });

  try {
    const request = await waitFor(
      () => assistantRequestOf(bodies, instructions),
      CAPTURE_TIMEOUT_MS,
    );

    if (request === undefined) throw new Error("Claude Code sent no assistant request to capture.");

    const capture: ClaudeCapture = {
      claudeCodeVersion: installed,
      model,
      systemText: residualOf(surfaceTextOf(request), instructions),
      tools: (request.tools ?? []).map((tool) => JSON.stringify(tool)),
    };

    const problems = captureProblems(capture, instructions);

    if (problems.length > 0) throw new Error(problems.join("\n"));

    return capture;
  } finally {
    if (child.pid !== undefined) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    }

    server.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

export function readCapture(): ClaudeCapture {
  return captureFileSchema.parse(JSON.parse(readFileSync(CAPTURE_PATH, "utf8")));
}

export function writeCapture(capture: ClaudeCapture) {
  writeFileSync(CAPTURE_PATH, `${JSON.stringify(capture, null, 2)}\n`);
}
