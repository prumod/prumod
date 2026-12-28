// Captures what Codex adds to a request, without calling a model: `codex debug prompt-input` prints
// the input Codex would send, so nothing leaves the machine and no quota is spent. What is recorded:
// the text of every message before the person's turn (minus the instructions, which the fingerprint
// already hashes) with the date, the directories, the shell and the time zone normalised, and the
// tool list Codex adds. The command runs with a new empty CODEX_HOME, so no login and no user
// instruction or configuration can enter the file, and the parser refuses any message it does not know.
// `prompt-input` is not the `exec` path: what that leaves out is stated in `FINGERPRINT_COVERAGE`.
// The committed capture is `codex-capture.json`; the fingerprint reads it, and CI never runs Codex.
// Regenerate it with `bun run eval:assistant:capture` after any change to the harness.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  CODEX_VERSION,
  installedCodexVersion,
  newRunDirectory,
  promptInputArguments,
  runProbe,
  succeeded,
} from "./codexHarness.js";

/** The committed capture, next to this file. */
export const CAPTURE_PATH = join(import.meta.dirname, "codex-capture.json");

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

/**
 * The parts of a message Codex adds and the capture accepts: each starts with one of these tags. The
 * assistant's instructions and the person's message are the other two, matched by their whole text.
 * Any other part (a user's instruction file, for one) is refused, so private text never reaches the capture.
 */
const KNOWN_PART_TAGS = [
  "<permissions instructions>",
  "<tools>",
  "<multi_agent_role>",
  "<multi_agent_mode>",
  "<environment_context>",
] as const;

/** Whether a part of a message is one the capture expects: the instructions, a known tag, or the person's message. */
const isExpectedPart = (text: string, instructions: string, message: string) =>
  text === instructions ||
  text === message ||
  KNOWN_PART_TAGS.some((tag) => text.trimStart().startsWith(tag));

/**
 * The capture from the prompt input Codex printed: its messages before the last one, and its tools. The last
 * message must be the person's message; any part of an earlier message that is not the assistant's
 * instructions or a known Codex tag is an error, and the error does not quote it.
 */
export function captureOfPromptInput(
  output: string,
  instructions: string,
  model: string,
  message: string,
  codexVersion: string,
) {
  const items = z.array(inputItemSchema).parse(JSON.parse(output));
  const messages = items.filter((item) => item.type === "message");

  const parts = (item: (typeof messages)[number]) =>
    (item.content ?? []).map((part) => part.text ?? "");

  const lastMessage = messages[messages.length - 1];

  if (lastMessage === undefined || parts(lastMessage).join("\n") !== message) {
    throw new Error("The last message of the captured prompt is not the capture's own message.");
  }

  const unexpected = messages
    .slice(0, -1)
    .flatMap(parts)
    .filter((text) => !isExpectedPart(text, instructions, message));

  if (unexpected.length > 0) {
    throw new Error(
      `The captured prompt has ${unexpected.length} message part(s) the capture does not know; they may be private, so none is written.`,
    );
  }

  const systemText = messages.slice(0, -1).flatMap(parts).join("\n");

  const tools = items
    .flatMap((item) => item.tools ?? [])
    .flatMap((namespace) =>
      (namespace.tools ?? []).map((tool) => JSON.stringify({ namespace: namespace.name, ...tool })),
    );

  return {
    codexVersion,
    model,
    systemText: residualOf(systemText, instructions),
    tools,
  } satisfies CodexCapture;
}

/** The message the capture sends, which `captureOfPromptInput` finds again at the end of the prompt. */
export const CAPTURE_MESSAGE = "captura do harness";

/**
 * Runs `codex debug prompt-input` once with the harness's configuration, the tool server's included, and
 * reads what it printed. It runs in an empty CODEX_HOME, and stops before it runs when the installed
 * Codex is not the pinned version: the capture is stamped with the version the binary reports.
 */
export async function captureCodexSurface(
  instructions: string,
  model: string,
  requestId: string,
): Promise<CodexCapture> {
  const installed = await installedCodexVersion();

  if (installed !== CODEX_VERSION) {
    throw new Error(
      `The installed Codex is ${installed ?? "unknown"}; the capture is for ${CODEX_VERSION}.`,
    );
  }

  const run = newRunDirectory("prumod-capture-", instructions);

  try {
    const child = await runProbe(
      promptInputArguments(
        model,
        run,
        { requestId, tracePath: join(run.directory, "trace.json") },
        CAPTURE_MESSAGE,
      ),
      "empty",
    );

    if (!succeeded(child)) {
      throw new Error("Codex printed no prompt input to capture.");
    }

    return captureOfPromptInput(child.stdout, instructions, model, CAPTURE_MESSAGE, installed);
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

/**
 * The built-ins a judge must not have: Code Mode (`exec` runs a standalone cell, which the JSONL reports with
 * no tool item, so a judge that used it would look like one that answered from the evidence) and the
 * collaboration tools (several have no JSONL item either).
 */
const JUDGE_FORBIDDEN_TOOLS = [
  "exec",
  "wait",
  "spawn_agent",
  "send_input",
  "send_message",
  "resume_agent",
  "wait_agent",
  "close_agent",
  "list_agents",
  "assign_task",
];

/** The names of the tools a printed prompt input lists, those inside a namespace and those that stand alone. */
function toolNamesOf(items: readonly z.infer<typeof inputItemSchema>[]) {
  return items
    .flatMap((item) => item.tools ?? [])
    .flatMap((entry) =>
      entry.tools === undefined ? [entry.name] : entry.tools.map((tool) => tool.name),
    );
}

/** The items a printed prompt input holds, or null when it is not a list of items. */
function printedItemsOf(printed: string) {
  try {
    const parsed = z.array(inputItemSchema).safeParse(JSON.parse(printed));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Why the tool surface a judge launch prints is not closed: one problem for each forbidden tool it lists, and one
 * when the output cannot be read (what a judge could call is then unknown, and its silence proves nothing).
 */
export function judgeSurfaceProblems(printed: string): string[] {
  const items = printedItemsOf(printed);

  if (items === null) return ["the judge's prompt input cannot be read, so its tools are unknown"];

  return toolNamesOf(items)
    .filter((name) => JUDGE_FORBIDDEN_TOOLS.includes(name))
    .map((name) => `the judge's launch still lists the tool ${name}`);
}

/**
 * Reads the tool surface of the judge's launch: `codex debug prompt-input` with the judge's flags (no tool
 * server, the built-ins off) in an empty CODEX_HOME, which calls no model, and the problems it shows. A
 * judge's reply with no tool event is accepted only because this surface lists nothing that acts silently.
 */
export async function judgeSurfaceOf(instructions: string, model: string) {
  const run = newRunDirectory("prumod-judge-surface-", instructions);

  try {
    const child = await runProbe(promptInputArguments(model, run, null, CAPTURE_MESSAGE), "empty");

    return succeeded(child)
      ? judgeSurfaceProblems(child.stdout)
      : ["Codex printed no prompt input for the judge's launch"];
  } finally {
    rmSync(run.directory, { recursive: true, force: true });
  }
}
