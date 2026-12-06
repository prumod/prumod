// Minimal stdio MCP server (newline-delimited JSON-RPC 2.0), no dependencies.
// Exposes one tool that returns a token the learning test looks for in the model's run.
import { createInterface } from "node:readline";

const TOKEN = process.env.LEARNING_ECHO_TOKEN ?? "LEARNING-ECHO-TOKEN";

const send = (message) => process.stdout.write(JSON.stringify(message) + "\n");

createInterface({ input: process.stdin }).on("line", (line) => {
  let msg;

  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }

  if (msg.id === undefined) return; // notifications get no reply

  switch (msg.method) {
    case "initialize":
      return send({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "learning-echo", version: "0.0.1" },
        },
      });
    case "tools/list":
      return send({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          tools: [
            {
              name: "learning_fact",
              description:
                "Returns the learning fact token. Call it when asked for the learning fact.",
              inputSchema: { type: "object", properties: {}, additionalProperties: false },
            },
          ],
        },
      });
    case "tools/call":
      return send({
        jsonrpc: "2.0",
        id: msg.id,
        result: { content: [{ type: "text", text: TOKEN }] },
      });
    default:
      return send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "not found" } });
  }
});
