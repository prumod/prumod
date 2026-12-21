import { describe, expect, it } from "vitest";
import {
  initialManageAccessState,
  manageAccessMessage,
  manageAccessReducer,
  type ManageAccessState,
} from "./manageAccess.js";

const ana = {
  userId: "ana",
  name: "Ana",
  email: "ana@example.test",
  administrator: false,
  status: "pending" as const,
};

const bruno = {
  userId: "bruno",
  name: "Bruno",
  email: "bruno@example.test",
  administrator: false,
  status: "approved" as const,
};

function reduce(state: ManageAccessState, ...actions: Parameters<typeof manageAccessReducer>[1][]) {
  return actions.reduce(manageAccessReducer, state);
}

describe("manage access lifecycle", () => {
  it("drops an older list response after a newer request succeeds", () => {
    const state = reduce(
      initialManageAccessState,
      { type: "loadStarted", requestGen: 1 },
      { type: "loadStarted", requestGen: 2 },
      { type: "loadSucceeded", requestGen: 2, people: [bruno] },
      { type: "loadSucceeded", requestGen: 1, people: [ana] },
    );

    expect(state.load).toMatchObject({ status: "ready", requestGen: 2, people: [bruno] });
  });

  it("keeps the last good list when the latest refresh fails", () => {
    const state = reduce(
      initialManageAccessState,
      { type: "loadStarted", requestGen: 1 },
      { type: "loadSucceeded", requestGen: 1, people: [ana] },
      { type: "loadStarted", requestGen: 2 },
      { type: "loadFailed", requestGen: 2 },
    );

    expect(state.load).toMatchObject({ status: "error", people: [ana] });
    expect(manageAccessMessage(state)).toBe("Não foi possível carregar os acessos.");
  });

  it("drops a failure for an older request", () => {
    const state = reduce(
      initialManageAccessState,
      { type: "loadStarted", requestGen: 1 },
      { type: "loadStarted", requestGen: 2 },
      { type: "loadSucceeded", requestGen: 2, people: [bruno] },
      { type: "loadFailed", requestGen: 1 },
    );

    expect(state.load).toMatchObject({ status: "ready", people: [bruno] });
    expect(manageAccessMessage(state)).toBeNull();
  });

  it("keeps a failed change visible through the refresh that follows it", () => {
    const state = reduce(
      initialManageAccessState,
      { type: "loadStarted", requestGen: 1 },
      { type: "loadSucceeded", requestGen: 1, people: [ana] },
      { type: "changeStarted" },
      { type: "changeFailed" },
      { type: "loadStarted", requestGen: 2 },
      { type: "loadSucceeded", requestGen: 2, people: [bruno] },
    );

    expect(state.load).toMatchObject({ status: "ready", people: [bruno] });
    expect(manageAccessMessage(state)).toBe("Não foi possível alterar o acesso.");
  });

  it("clears a failed change when the next change starts or succeeds", () => {
    const failed = reduce(
      initialManageAccessState,
      { type: "changeStarted" },
      { type: "changeFailed" },
    );

    const retried = manageAccessReducer(failed, { type: "changeStarted" });

    expect(retried.change).toBe("pending");
    expect(manageAccessMessage(retried)).toBeNull();
    expect(manageAccessReducer(retried, { type: "changeSucceeded" }).change).toBe("idle");
  });

  it("reports both failures when a change and the refresh after it fail", () => {
    const state = reduce(
      initialManageAccessState,
      { type: "loadStarted", requestGen: 1 },
      { type: "loadSucceeded", requestGen: 1, people: [ana] },
      { type: "changeStarted" },
      { type: "changeFailed" },
      { type: "loadStarted", requestGen: 2 },
      { type: "loadFailed", requestGen: 2 },
    );

    expect(manageAccessMessage(state)).toBe(
      "Não foi possível alterar o acesso nem carregar a lista atualizada.",
    );
  });
});
