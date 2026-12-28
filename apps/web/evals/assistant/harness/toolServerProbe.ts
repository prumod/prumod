// What the Prumod tool server tells Codex: its tool list, read by starting the server and doing the MCP
// handshake over stdio, as Codex does. The fingerprint hashes this listing, so a change to the way the
// server describes a tool (a description, a schema, a wrapper around either) changes the hash.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { bunCommand, TOOL_SERVER_NAME, TOOL_SERVER_PATH } from "./codexHarness.js";

const HANDSHAKE_TIMEOUT_MS = 30_000;

const LIST_REQUEST_ID = 2;

const listingSchema = z.object({
  id: z.number().optional(),
  result: z.object({ tools: z.array(z.object({ name: z.string() }).passthrough()) }).optional(),
});

/** The handshake's three messages: initialize, the initialized notification, and tools/list. */
const HANDSHAKE = [
  {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "prumod-eval-fingerprint", version: "0" },
    },
  },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: LIST_REQUEST_ID, method: "tools/list" },
]
  .map((message) => JSON.stringify(message))
  .join("\n");

/**
 * The tools the server lists for a request, one JSON string per tool in the namespace Codex gives an
 * MCP server's tools (`mcp__prumod`), as the capture lists Codex's own. Rejects when the server does not answer.
 */
export function listToolServerTools(requestId: string): Promise<string[]> {
  const directory = mkdtempSync(join(tmpdir(), "prumod-listing-"));

  return new Promise<string[]>((resolve, reject) => {
    const child = spawn(bunCommand(), [TOOL_SERVER_PATH], {
      env: {
        PATH: process.env.PATH ?? "",
        EVAL_REQUEST_ID: requestId,
        EVAL_TRACE_PATH: join(directory, "trace.json"),
      },
      stdio: ["pipe", "pipe", "ignore"],
    });

    const timer = setTimeout(
      () => finish(new Error("The tool server did not list its tools in time.")),
      HANDSHAKE_TIMEOUT_MS,
    );

    function finish(outcome: Error | string[]) {
      clearTimeout(timer);
      child.kill("SIGKILL");
      rmSync(directory, { recursive: true, force: true });

      if (outcome instanceof Error) reject(outcome);
      else resolve(outcome);
    }

    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const parsed = listingSchema.safeParse(JSON.parse(line));

        if (parsed.success && parsed.data.id === LIST_REQUEST_ID && parsed.data.result) {
          finish(
            parsed.data.result.tools.map((tool) =>
              JSON.stringify({ namespace: `mcp__${TOOL_SERVER_NAME}`, ...tool }),
            ),
          );
        }
      } catch {
        // A line that is not JSON is not the answer.
      }
    });

    child.on("error", (error) => finish(error));
    child.on("exit", () => finish(new Error("The tool server ended before it listed its tools.")));
    child.stdin.write(`${HANDSHAKE}\n`);
  });
}
