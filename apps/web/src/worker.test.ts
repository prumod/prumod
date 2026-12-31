import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SECURITY_HEADERS } from "./shared/api/securityHeaders.js";
import { createWorker } from "./worker.js";

function expectAllSecurityHeaders(response: Response) {
  for (const [name, value] of SECURITY_HEADERS) {
    expect(response.headers.get(name)).toBe(value);
  }
}

describe("worker entry security headers", () => {
  it("applies every security header to normal responses", async () => {
    const worker = createWorker({
      fetch: () => new Response("ok", { status: 200 }),
    });

    const response = await worker.fetch(new Request("https://prumod.pt/"));

    expect(response.status).toBe(200);
    expectAllSecurityHeaders(response);
  });

  it("applies every security header to thrown Response refusals", async () => {
    const worker = createWorker({
      fetch: () => Promise.reject(new Response("Forbidden", { status: 403 })),
    });

    const response = await worker.fetch(new Request("https://prumod.pt/api/private"));

    expect(response.status).toBe(403);
    expectAllSecurityHeaders(response);
  });

  it("logs a sanitized error and applies security headers on unexpected errors", async () => {
    const worker = createWorker({
      fetch: () => Promise.reject(new Error("boom")),
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const response = await worker.fetch(
        new Request("https://prumod.pt/_serverFn/unknown?token=secret", { method: "POST" }),
      );

      expect(response.status).toBe(500);
      expectAllSecurityHeaders(response);
      expect(errorSpy).toHaveBeenCalledWith("worker.fetch.unhandled", {
        method: "POST",
        pathname: "/_serverFn/unknown",
        error: "boom",
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("keeps apps/web/public/_headers in sync with SECURITY_HEADERS", () => {
    const raw = readFileSync(resolve(import.meta.dirname, "../public/_headers"), "utf8");

    const lines = raw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("/"));

    const expected = SECURITY_HEADERS.map(([name, value]) => `${name}: ${value}`);

    expect(lines).toEqual(expected);
  });
});
