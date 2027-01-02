import { describe, expect, it } from "vitest";
import { applyGroupCategoria, type CategoriaWriteOutcome } from "./categoriaBatch.js";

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

  it("returns the exact refusal message for a single lote and still refreshes", async () => {
    let refreshed = false;

    const feedback = await applyGroupCategoria(
      [{ id: "lote-1", numero: 1 }],
      async () => ({ outcome: "refused", message: "O lote não tem categoria manual para repor." }),
      async () => {
        refreshed = true;
      },
    );

    expect(refreshed).toBe(true);
    expect(feedback).toBe("O lote não tem categoria manual para repor.");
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
});
