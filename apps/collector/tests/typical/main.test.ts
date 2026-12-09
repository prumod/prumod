import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import { main } from "../../src/main";
import { FixedClock } from "../../src/modules/recolha/recolha";
import { expectContentFreeAlert } from "../support/alerts";

// Typical test: main.ts, as the scheduled job runs it, reports a failure it does not expect as
// the content-free `collection_failed` event and an exit code, and writes nothing else to the
// job's public log: no error message, stack, SQL statement or parameter.

const clock = new FixedClock(new Date("2026-12-02T10:25:00Z"));
let printed: MockInstance[];

beforeEach(() => {
  printed = [
    vi.spyOn(console, "log"),
    vi.spyOn(console, "error"),
    vi.spyOn(console, "warn"),
    vi.spyOn(process.stdout, "write"),
    vi.spyOn(process.stderr, "write"),
  ];
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function run(env: Record<string, string>, job?: "collect" | "replay") {
  const log: string[] = [];
  const code = await main(env, { log: (line) => log.push(line), clock }, job);

  for (const spy of printed) expect(spy).not.toHaveBeenCalled();

  return { code, log };
}

describe("main", () => {
  it("reports an environment it cannot read as a failed run, without the environment", async () => {
    const { code, log } = await run({ FEED_URL: "https://user:secret@not a url" });

    expect(code).toBe(1);
    expectContentFreeAlert(log);
    expect(log).toEqual([
      JSON.stringify({ event: "collection_failed", reason: "unexpected", errorClass: "ZodError" }),
    ]);
  });

  it("reports a database it cannot reach as a failed run, without the error's message", async () => {
    const { code, log } = await run({
      DATABASE_URL: "postgres://cairn_collector:secret@127.0.0.1:9/prumod",
      FEED_URL: "https://files.diariodarepublica.pt/rss/serie2&parte=l.xml",
    });

    expect(code).toBe(1);
    expectContentFreeAlert(log);
    expect(log).toHaveLength(1);
    expect(log[0]).not.toMatch(/secret|127\.0\.0\.1|SELECT/);
  });

  it("reports the same failures for the replay of the «por ler» items", async () => {
    const unreadable = await run({ FEED_URL: "https://user:secret@not a url" }, "replay");

    const unreachable = await run(
      {
        DATABASE_URL: "postgres://cairn_collector:secret@127.0.0.1:9/prumod",
        FEED_URL: "https://files.diariodarepublica.pt/rss/serie2&parte=l.xml",
      },
      "replay",
    );

    expect(unreadable.code).toBe(1);
    expect(unreadable.log).toEqual([
      JSON.stringify({ event: "collection_failed", reason: "unexpected", errorClass: "ZodError" }),
    ]);
    expect(unreachable.code).toBe(1);
    expectContentFreeAlert(unreachable.log);
    expect(unreachable.log[0]).not.toMatch(/secret|127\.0\.0\.1|SELECT/);
  });
});
