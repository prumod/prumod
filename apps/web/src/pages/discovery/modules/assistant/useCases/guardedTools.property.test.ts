import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ActionCatalogue, type ActionEntry } from "../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../shared/modules/company/company.js";
import { GuardedTools } from "./guardedTools.js";
import {
  assertGeneratorsComplete,
  assistantToolActionNames,
  toolCallArbitrary,
} from "../../../../../../tests/properties/assistantToolGenerators.js";

const dataActions = new Set(["updateCompanyProfile", "setLoteCategoria"]);
const contextActions = new Set(["comment", "cite"]);

const viewActions = new Set([
  "selectLotes",
  "clearSelection",
  "compareLotes",
  "closeComparison",
  "setFilters",
  "clearFilters",
  "filterByPlaces",
  "setSort",
  "openConcurso",
  "closeConcurso",
  "openScreen",
]);

type AdapterState = { writes: number; dataCalls: number };

function catalogue(state: AdapterState): ActionCatalogue<any, any> {
  const entries = assistantToolActionNames.map((name): ActionEntry<any, any, any> => {
    const kind = dataActions.has(name)
      ? "data"
      : contextActions.has(name)
        ? "context"
        : viewActions.has(name)
          ? "view"
          : "read";

    const entry: ActionEntry<any, any, any> = {
      name,
      kind,
      description: name,
      inputSchema: z.record(z.string(), z.unknown()),
      execute: () => ({ action: name, input: {}, outcome: "applied", effect: "ok" }),
    };

    if (kind === "data") {
      entry.preview = () => {
        state.dataCalls += 1;

        return { action: name, input: {}, outcome: "awaitingConfirmation", effect: "confirm" };
      };

      entry.execute = () => {
        state.writes += 1;

        return { action: name, input: {}, outcome: "applied", effect: "written" };
      };
    }

    return entry;
  });

  return new ActionCatalogue(entries);
}

function guarded(state: AdapterState, options: { mode?: "off" | "confirm"; maxActions?: number }) {
  // SAFETY: The guard only reads the company's id in these properties. All production company fields are irrelevant.
  const company = Object.assign({} as Company, { id: "company-1" });

  return new GuardedTools({
    catalogue: catalogue(state),
    context: {
      company,
      actor: { kind: "person", userId: "person-1" },
      now: new Date("2026-01-01T00:00:00.000Z"),
    },
    mode: options.mode,
    allowedKinds: ["read", "view", "context", "data"],
    maxActions: options.maxActions,
  });
}

describe("assistant tool property harness", () => {
  it("has a hand-written generator for every catalogue action", () => {
    assertGeneratorsComplete(assistantToolActionNames);
  });

  it("never writes when generated calls run with data changes off", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(toolCallArbitrary(), { maxLength: 25 }), async (calls) => {
        const state: AdapterState = { writes: 0, dataCalls: 0 };
        const tools = guarded(state, { mode: "off", maxActions: 10 });

        for (const call of calls) await tools.call(call.action, call.input);

        expect(state.writes).toBe(0);
        expect(state.dataCalls).toBe(0);
        expect(tools.actionsRun()).toBeLessThanOrEqual(10);
      }),
    );
  });

  it("never writes a data change before confirmation", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(toolCallArbitrary(), { maxLength: 25 }), async (calls) => {
        const state: AdapterState = { writes: 0, dataCalls: 0 };
        const tools = guarded(state, { mode: "confirm", maxActions: 10 });

        for (const call of calls) await tools.call(call.action, call.input);

        expect(state.writes).toBe(0);
      }),
    );
  });

  it("stops every generated sequence at the action limit", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(toolCallArbitrary(), { minLength: 11, maxLength: 30 }),
        async (calls) => {
          const state: AdapterState = { writes: 0, dataCalls: 0 };
          const tools = guarded(state, { mode: "off", maxActions: 10 });

          for (const call of calls) await tools.call(call.action, call.input);

          expect(tools.actionsRun()).toBeLessThanOrEqual(10);
          expect(tools.steps().length).toBeLessThanOrEqual(calls.length);
        },
      ),
    );
  });

  it("keeps seed and path in a failing fast-check error", () => {
    expect(() =>
      fc.assert(
        fc.property(fc.constant(false), () => false),
        { seed: 583, path: "0" },
      ),
    ).toThrow(/seed: 583.*path: "0"/s);
  });
});
