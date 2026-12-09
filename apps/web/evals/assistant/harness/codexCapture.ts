// Captures what Codex adds to a request, without calling a model: `codex debug prompt-input` prints
// the input Codex would send, so nothing leaves the machine and no quota is spent. What is recorded:
// the text of every message before the person's turn (minus the instructions, which the fingerprint
// already hashes) with the date, the directories, the shell and the time zone normalised, and the
// tool list Codex adds. The committed capture is `codex-capture.json`; the fingerprint reads it, and CI never
// runs Codex. Regenerate it with `bun run eval:assistant:capture` after any change to the harness.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  CODEX_VERSION,
  codexEnvironment,
  newRunDirectory,
  promptInputArguments,
  runChild,
} from "./codexHarness.js";

/** The committed capture, next to this file. */
export const CAPTURE_PATH = join(import.meta.dirname, "codex-capture.json");

const CAPTURE_TIMEOUT_MS = 120_000;

const toolSchema = z.object({ name: z.string() }).passthrough();

/** One item of the prompt input: a message, or the tools Codex adds (grouped in namespaces). */
const inputItemSchema = z
  .object({
    type: z.string(),
    content: z.array(z.object({ text: z.string().optional() }).passthrough()).optional(),
    tools: z
      .array(z.object({ name: z.string(), tools: z.array(toolSchema).optional() }).passthrough())
      .optional(),
  })
  .passthrough();

const captureFileSchema = z.object({
  codexVersion: z.string(),
  model: z.string(),
  systemText: z.string(),
  tools: z.array(z.string()),
});

export type CodexCapture = z.infer<typeof captureFileSchema>;

/** Dates, directories, the shell and the time zone change from machine to machine; the capture keeps their place, not their value. */
export function normaliseSurface(text: string) {
  return text
    .replace(/<cwd>.*<\/cwd>/g, "<cwd><diretório></cwd>")
    .replace(/<root>.*?<\/root>/g, "<root><diretório></root>")
    .replace(/<shell>.*?<\/shell>/g, "<shell><shell></shell>")
    .replace(/<current_date>.*?<\/current_date>/g, "<current_date><data></current_date>")
    .replace(/<timezone>.*?<\/timezone>/g, "<timezone><fuso></timezone>");
}

/** The system text Codex adds: the captured text without the instructions, normalised. */
export function residualOf(systemText: string, instructions: string) {
  if (!systemText.includes(instructions)) {
    throw new Error("The captured system text does not contain the assistant's instructions.");
  }

  return normaliseSurface(systemText.replace(instructions, "<instruções>"));
}

/** The capture from the prompt input Codex printed: its messages before the last one, and its tools. */
export function captureOfPromptInput(output: string, instructions: string, model: string) {
  const items = z.array(inputItemSchema).parse(JSON.parse(output));
  const messages = items.filter((item) => item.type === "message").slice(0, -1);

  const systemText = messages
    .flatMap((message) => (message.content ?? []).map((part) => part.text ?? ""))
    .join("\n");

  const tools = items
    .flatMap((item) => item.tools ?? [])
    .flatMap((namespace) =>
      (namespace.tools ?? []).map((tool) => JSON.stringify({ namespace: namespace.name, ...tool })),
    );

  return {
    codexVersion: CODEX_VERSION,
    model,
    systemText: residualOf(systemText, instructions),
    tools,
  } satisfies CodexCapture;
}

/** Runs `codex debug prompt-input` once with the harness's configuration and reads what it printed. */
export async function captureCodexSurface(
  instructions: string,
  model: string,
): Promise<CodexCapture> {
  const run = newRunDirectory("prumod-capture-", instructions);

  try {
    const child = await runChild("codex", promptInputArguments(model, run, "captura do harness"), {
      cwd: run.workDirectory,
      env: codexEnvironment(run),
      timeoutMs: CAPTURE_TIMEOUT_MS,
    });

    if (child.timedOut || child.exitCode !== 0) {
      throw new Error("Codex printed no prompt input to capture.");
    }

    return captureOfPromptInput(child.stdout, instructions, model);
  } finally {
    rmSync(run.directory, { recursive: true, force: true });
  }
}

/** The committed capture, or the error that says it is missing or no longer parses. */
export function readCapture(): CodexCapture {
  return captureFileSchema.parse(JSON.parse(readFileSync(CAPTURE_PATH, "utf8")));
}

export function writeCapture(capture: CodexCapture) {
  writeFileSync(CAPTURE_PATH, `${JSON.stringify(capture, null, 2)}\n`);
}
