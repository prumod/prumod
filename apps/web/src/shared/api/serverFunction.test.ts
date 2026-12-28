import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetchWithin, saveFailureText } from "./serverFunction.js";

let hungServer: Server;
let url: string;

beforeEach(async () => {
  hungServer = createServer(() => {}).listen(0, "127.0.0.1");
  await once(hungServer, "listening");
  // SAFETY: a server that listens on a TCP port has an AddressInfo.
  url = `http://127.0.0.1:${(hungServer.address() as AddressInfo).port}/`;
});

afterEach(async () => {
  hungServer.closeAllConnections();
  hungServer.close();
  await once(hungServer, "close");
});

describe("fetchWithin", () => {
  it("fails when the server accepts the call and never answers", async () => {
    const failure: Error = await fetchWithin(100)(url).then(
      () => new Error("answered"),
      (error: Error) => error,
    );

    expect(failure.name).toBe("TimeoutError");
    // The save may have been stored, so the person is not told that it failed.
    expect(saveFailureText(failure, "Não foi possível guardar.")).toContain(
      "não respondeu a tempo",
    );
  });

  it("still ends when the caller aborts first", async () => {
    const caller = new AbortController();
    const call = fetchWithin(10_000)(url, { signal: caller.signal });

    caller.abort();

    await expect(call).rejects.toMatchObject({ name: "AbortError" });
  });
});
