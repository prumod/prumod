import { describe, expect, it } from "vitest";
import {
  applyGroupCategoria,
  createCategoriaFeedbackGate,
  type CategoriaWriteOutcome,
} from "./categoriaBatch.js";

describe("grouped lote categoria writes", () => {
  it("waits for a delayed success alongside a rejection, refreshes after settlement, and identifies the failed lote", async () => {
    const events: string[] = [];
    let releaseLote2: ((value: CategoriaWriteOutcome) => void) | undefined;

    const pending = applyGroupCategoria(
      [
        { id: "lote-2", numero: 2 },
        { id: "lote-3", numero: 3 },
      ],
      (loteId) => {
        if (loteId === "lote-3") {
          events.push("reject-3");

          return Promise.reject(new Error("network"));
        }

        return new Promise<CategoriaWriteOutcome>((resolve) => {
          releaseLote2 = (value) => {
            events.push("resolve-2");
            resolve(value);
          };
        });
      },
      async () => {
        events.push("refresh");
      },
    );

    await Promise.resolve();
    expect(events).toEqual(["reject-3"]);

    releaseLote2?.({ outcome: "applied" });

    const feedback = await pending;

    expect(events).toEqual(["reject-3", "resolve-2", "refresh"]);
    expect(feedback).toBe("Lote 3: não foi possível guardar a categoria.");
  });

  it("identifies refused members in a grouped write and refreshes after all settle", async () => {
    let refreshed = false;

    const feedback = await applyGroupCategoria(
      [
        { id: "lote-2", numero: 2 },
        { id: "lote-3", numero: 3 },
      ],
      async (loteId) =>
        loteId === "lote-2"
          ? { outcome: "applied" }
          : { outcome: "refused", message: "O lote está fora do raio." },
      async () => {
        refreshed = true;
      },
    );

    expect(refreshed).toBe(true);
    expect(feedback).toBe("Lote 3: O lote está fora do raio.");
  });

  it("suppresses stale refusal feedback after navigation while still refreshing queries", async () => {
    const gate = createCategoriaFeedbackGate();
    const published: Array<string | null> = [];
    let refreshes = 0;
    let resolveSlow: ((value: CategoriaWriteOutcome) => void) | undefined;

    const token = gate.begin();

    const pending = gate.run(
      token,
      [{ id: "lote-a", numero: 1 }],
      () =>
        new Promise<CategoriaWriteOutcome>((resolve) => {
          resolveSlow = resolve;
        }),
      async () => {
        refreshes += 1;
      },
      (feedback) => published.push(feedback),
    );

    gate.invalidate();
    resolveSlow?.({ outcome: "refused", message: "Recusado em A." });
    await pending;

    expect(refreshes).toBe(1);
    expect(published).toEqual([]);
  });

  it("suppresses feedback when a paused mutation starts only after navigation invalidated its token", async () => {
    const gate = createCategoriaFeedbackGate();
    const published: Array<string | null> = [];
    let refreshes = 0;

    const token = gate.begin();

    gate.invalidate();

    await gate.run(
      token,
      [{ id: "lote-a", numero: 1 }],
      async () => ({ outcome: "refused", message: "Recusado em A." }),
      async () => {
        refreshes += 1;
      },
      (feedback) => published.push(feedback),
    );

    expect(refreshes).toBe(1);
    expect(published).toEqual([]);
  });

  it("ignores an older edit that settles after a newer edit in reversed completion order", async () => {
    const gate = createCategoriaFeedbackGate();
    let currentFeedback: string | null = null;
    let refreshes = 0;
    let resolveFirst: ((value: CategoriaWriteOutcome) => void) | undefined;
    let resolveSecond: ((value: CategoriaWriteOutcome) => void) | undefined;

    const firstToken = gate.begin();

    const first = gate.run(
      firstToken,
      [{ id: "lote-1", numero: 1 }],
      () =>
        new Promise<CategoriaWriteOutcome>((resolve) => {
          resolveFirst = resolve;
        }),
      async () => {
        refreshes += 1;
      },
      (feedback) => {
        currentFeedback = feedback;
      },
    );

    const secondToken = gate.begin();

    const second = gate.run(
      secondToken,
      [{ id: "lote-1", numero: 1 }],
      () =>
        new Promise<CategoriaWriteOutcome>((resolve) => {
          resolveSecond = resolve;
        }),
      async () => {
        refreshes += 1;
      },
      (feedback) => {
        currentFeedback = feedback;
      },
    );

    resolveSecond?.({ outcome: "refused", message: "Recusa recente." });
    await second;
    expect(currentFeedback).toBe("Recusa recente.");

    resolveFirst?.({ outcome: "applied" });
    await first;

    expect(refreshes).toBe(2);
    expect(currentFeedback).toBe("Recusa recente.");
  });
});
