// Scripted local stand-in for the Anthropic Messages API, used by the AI SDK learning tests.
// It records every request and answers with the responder's Response. It listens on 127.0.0.1 only,
// makes no outside call and needs no credential.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { z } from "zod";
import type { WireRequest, WireResponder, WireServer } from "./anthropicWire";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function startAnthropicStandIn(respond: WireResponder): Promise<WireServer> {
  const requests: WireRequest[] = [];

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const recorded: WireRequest = { path: req.url ?? "", body: JSON.parse(await readBody(req)) };
    requests.push(recorded);

    const response = respond(recorded, requests.length);
    res.statusCode = response.status;
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.end(await response.text());
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const address = z.object({ port: z.number() }).safeParse(server.address());

  if (!address.success) {
    throw new Error("The Anthropic stand-in failed to bind a TCP port.");
  }

  return {
    baseURL: `http://127.0.0.1:${address.data.port}/v1`,
    requests,
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
