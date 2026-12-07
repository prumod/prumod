// Captures what OpenCode adds to a request, without calling a model. The capture points OpenCode's
// provider at a local server that records the request and answers with an error, so nothing leaves
// the machine and no free quota is spent. What is recorded: the system text (minus the instructions,
// which the fingerprint already hashes) with the date and the working directory normalised, and the
// tool list. The committed capture is `opencode-capture.json`; the fingerprint reads it, and CI never
// runs OpenCode. Regenerate it with `bun run eval:assistant:capture` after any change to the harness.
import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  harnessConfigOf,
  newRunDirectory,
  OPENCODE_VERSION,
  opencodeArguments,
  opencodeEnvironment,
} from "./opencodeHarness.js";

/** The committed capture, next to this file. */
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

/** Dates and directories change from run to run; the capture keeps their place, not their value. */
export function normaliseSurface(text: string) {
  return text
    .replace(/Today's date: .*/, "Today's date: <data>")
    .replace(/Working directory: .*/, "Working directory: <diretório>")
    .replace(/Workspace root folder: .*/, "Workspace root folder: <diretório>");
}

/** The system text OpenCode adds: the captured system text without the instructions, normalised. */
export function residualOf(systemText: string, instructions: string) {
  if (!systemText.includes(instructions)) {
    throw new Error("The captured system text does not contain the assistant's instructions.");
  }

  return normaliseSurface(systemText.replace(instructions, "<instruções>"));
}

/** Answers with an error and records each request body: nothing is forwarded to a provider. */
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

/** The first recorded request whose system text holds the instructions: the assistant's turn, not the title. */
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

/** Runs OpenCode once against the recording server and reads what it sent for the assistant's turn. */
export async function captureOpenCodeSurface(
  instructions: string,
  model: string,
): Promise<OpenCodeCapture> {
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

  const child = spawn("opencode", opencodeArguments(model, "captura do harness"), {
    cwd: directory,
    env: opencodeEnvironment(configDirectory, config),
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

    return {
      opencodeVersion: OPENCODE_VERSION,
      model,
      systemText: residualOf(system, instructions),
      tools: (request.tools ?? []).map((tool) => JSON.stringify(tool)),
    };
  } finally {
    child.kill();
    server.close();
  }
}

/** The committed capture, or the error that says it is missing or no longer parses. */
export function readCapture(): OpenCodeCapture {
  return captureFileSchema.parse(JSON.parse(readFileSync(CAPTURE_PATH, "utf8")));
}

export function writeCapture(capture: OpenCodeCapture) {
  writeFileSync(CAPTURE_PATH, `${JSON.stringify(capture, null, 2)}\n`);
}
