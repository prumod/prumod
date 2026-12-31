import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  assertLaunchAllowed,
  harnessConfigOf,
  installedOpenCodeVersion,
  newRunDirectory,
  OPENCODE_VERSION,
  opencodeArguments,
  opencodeEnvironment,
  TOOL_SERVER_PATH,
} from "./opencodeHarness.js";

export const CAPTURE_PATH = join(import.meta.dirname, "opencode-capture.json");

const CAPTURE_TIMEOUT_MS = 120_000;

const capturedRequestSchema = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
  tools: z.array(z.unknown()).optional(),
});

const captureFileSchema = z.object({
  opencodeVersion: z.string(),
  model: z.string(),
  systemText: z.string(),
  tools: z.array(z.string()),
});

export type OpenCodeCapture = z.infer<typeof captureFileSchema>;

export function normaliseSurface(text: string) {
  return text
    .replace(/Today's date: .*/, "Today's date: <data>")
    .replace(/Working directory: .*/, "Working directory: <diretório>")
    .replace(/Workspace root folder: .*/, "Workspace root folder: <diretório>");
}

export function residualOf(systemText: string, instructions: string) {
  if (!systemText.includes(instructions)) {
    throw new Error("The captured system text does not contain the assistant's instructions.");
  }

  return normaliseSurface(systemText.replace(instructions, "<instruções>"));
}

export function captureProblems(capture: OpenCodeCapture, instructions: string): string[] {
  return [
    ...(capture.opencodeVersion === OPENCODE_VERSION
      ? []
      : [`A captura é do OpenCode ${capture.opencodeVersion}, não de ${OPENCODE_VERSION}.`]),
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
      response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { message: "capture: no model is called" } }));
    });
  });
}

function assistantRequestOf(bodies: readonly string[], instructions: string) {
  return bodies
    .map((body) => capturedRequestSchema.safeParse(JSON.parse(body)))
    .flatMap((parsed) => (parsed.success ? [parsed.data] : []))
    .find((request) =>
      request.messages.some(
        (message) => message.role === "system" && String(message.content).includes(instructions),
      ),
    );
}

async function waitFor<T>(read: () => T | undefined, timeoutMs: number): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    const found = read();

    if (found !== undefined || Date.now() > deadline) return found;

    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

export async function captureOpenCodeSurface(
  instructions: string,
  model: string,
): Promise<OpenCodeCapture> {
  const installed = installedOpenCodeVersion();

  if (installed !== OPENCODE_VERSION) {
    throw new Error(
      `The installed OpenCode is ${installed ?? "unknown"}; the capture is for ${OPENCODE_VERSION}.`,
    );
  }

  const bodies: string[] = [];
  const server = recordingServer(bodies);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));

  // SAFETY: the server listens on a TCP port, so its address is an AddressInfo.
  const { port } = server.address() as AddressInfo;
  const { directory, configDirectory } = newRunDirectory("prumod-capture-");

  const config = harnessConfigOf({
    instructions,
    toolServer: null,
    providerBaseURL: `http://127.0.0.1:${port}/v1`,
  });

  const environment = opencodeEnvironment(configDirectory, config);

  assertLaunchAllowed(environment, config, configDirectory, { allowProviderBaseURL: true });

  const child = spawn("opencode", opencodeArguments(model, "captura do harness"), {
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

    if (request === undefined) throw new Error("OpenCode sent no assistant request to capture.");

    const system = request.messages
      .filter((message) => message.role === "system")
      .map((message) => String(message.content))
      .join("\n");

    const capture: OpenCodeCapture = {
      opencodeVersion: installed,
      model,
      systemText: residualOf(system, instructions),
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
  }
}

export function readCapture(): OpenCodeCapture {
  return captureFileSchema.parse(JSON.parse(readFileSync(CAPTURE_PATH, "utf8")));
}

export function writeCapture(capture: OpenCodeCapture) {
  writeFileSync(CAPTURE_PATH, `${JSON.stringify(capture, null, 2)}\n`);
}
