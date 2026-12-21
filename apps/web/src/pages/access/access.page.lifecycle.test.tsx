// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersonOutputDto } from "../../shared/modules/access/useCases/listPeople/listPeople.controller.js";
import { ManageAccess } from "./manageAccessPanel.js";

const ana: PersonOutputDto = {
  userId: "ana",
  name: "Ana",
  email: "ana@example.test",
  administrator: false,
  status: "pending",
};

const bruno: PersonOutputDto = {
  userId: "bruno",
  name: "Bruno",
  email: "bruno@example.test",
  administrator: false,
  status: "approved",
};

afterEach(cleanup);

function deferred<T>() {
  let resolve!: (value: T) => void;

  const promise = new Promise<T>((res) => {
    resolve = res;
  });

  return { promise, resolve };
}

describe("ManageAccess lifecycle", () => {
  it("keeps the newest StrictMode request when responses arrive out of order", async () => {
    const requests = [
      deferred<readonly PersonOutputDto[]>(),
      deferred<readonly PersonOutputDto[]>(),
    ];

    let requestIndex = 0;

    const listPeopleFn = vi.fn(() => requests[requestIndex++]!.promise);

    render(
      <StrictMode>
        <ManageAccess
          currentUserId="admin"
          readOnly={false}
          listPeopleFn={listPeopleFn}
          changeAccessFn={async () => ({ userId: "ana", status: "approved" as const })}
        />
      </StrictMode>,
    );

    await act(async () => requests[1]!.resolve([bruno]));
    expect(await screen.findByText("Bruno")).toBeTruthy();

    await act(async () => requests[0]!.resolve([ana]));
    expect(screen.queryByText("Ana")).toBeNull();
    expect(listPeopleFn).toHaveBeenCalledTimes(2);
  });

  it("does not refresh the list when a change finishes after unmount", async () => {
    const change = deferred<{ readonly userId: string; readonly status: "approved" }>();
    const listPeopleFn = vi.fn(async () => [ana]);

    const view = render(
      <ManageAccess
        currentUserId="admin"
        readOnly={false}
        listPeopleFn={listPeopleFn}
        changeAccessFn={() => change.promise}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Aprovar" }));
    view.unmount();

    await act(async () => change.resolve({ userId: "ana", status: "approved" }));
    expect(listPeopleFn).toHaveBeenCalledTimes(1);
  });

  it("shows a failed change and offers the actions again", async () => {
    render(
      <ManageAccess
        currentUserId="admin"
        readOnly={false}
        listPeopleFn={async () => [ana]}
        changeAccessFn={async () => {
          throw new Error("409");
        }}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Aprovar" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível alterar o acesso.",
    );
    expect(screen.getByRole("button", { name: "Aprovar" })).toHaveProperty("disabled", false);
  });

  it("guards a double click before React re-renders", async () => {
    const change = deferred<{ readonly userId: string; readonly status: "approved" }>();
    const changeAccessFn = vi.fn(() => change.promise);

    render(
      <ManageAccess
        currentUserId="admin"
        readOnly={false}
        listPeopleFn={async () => [ana]}
        changeAccessFn={changeAccessFn}
      />,
    );

    expect(await screen.findByText("Ana")).toBeTruthy();
    const approve = screen.getByRole("button", { name: "Aprovar" });

    // One outer act defers React's re-render, so the second click still reaches an enabled button
    // and only the synchronous in-flight ref can reject it.
    act(() => {
      fireEvent.click(approve);
      fireEvent.click(approve);
    });

    expect(changeAccessFn).toHaveBeenCalledTimes(1);
    expect(approve).toHaveProperty("disabled", true);
    await act(async () => change.resolve({ userId: "ana", status: "approved" }));
  });
});
