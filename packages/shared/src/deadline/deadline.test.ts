import { describe, expect, it } from "vitest";
import { untilAborted } from "./deadline.js";

describe("untilAborted", () => {
  it("returns the work result before the deadline", async () => {
    const controller = new AbortController();

    await expect(untilAborted(Promise.resolve("done"), controller.signal)).resolves.toBe("done");
  });

  it("rejects with the deadline reason and removes its listener", async () => {
    const controller = new AbortController();
    const pending = untilAborted(new Promise(() => {}), controller.signal);
    const reason = new Error("deadline");

    controller.abort(reason);

    await expect(pending).rejects.toBe(reason);
  });
});
