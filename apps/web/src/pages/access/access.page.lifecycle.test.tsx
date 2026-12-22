// @vitest-environment jsdom
import { StrictMode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  let reject!: (reason: Error) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

type People = readonly PersonOutputDto[];

type Change = { readonly userId: string; readonly status: PersonOutputDto["status"] };

const approved: Change = { userId: "ana", status: "approved" };

function renderPanel({
  listPeopleFn,
  changeAccessFn = async () => approved,
  strict = false,
}: {
  listPeopleFn: () => Promise<People>;
  changeAccessFn?: () => Promise<Change>;
  strict?: boolean;
}) {
  // The app's own client has no options either (router.tsx).
  const panel = (
    <QueryClientProvider client={new QueryClient()}>
      <ManageAccess
        currentUserId="admin"
        readOnly={false}
        listPeopleFn={listPeopleFn}
        changeAccessFn={changeAccessFn}
      />
    </QueryClientProvider>
  );

  return render(strict ? <StrictMode>{panel}</StrictMode> : panel);
}

async function approve() {
  fireEvent.click(await screen.findByRole("button", { name: "Aprovar" }));
}

const refused = async () => {
  throw new Error("409");
};

/** Loads Ana, then leaves two refreshes in flight, each started by a change. */
async function withTwoRefreshesInFlight() {
  const older = deferred<People>();
  const newer = deferred<People>();

  const listPeopleFn = vi
    .fn<() => Promise<People>>()
    .mockResolvedValueOnce([ana])
    .mockReturnValueOnce(older.promise)
    .mockReturnValueOnce(newer.promise);

  renderPanel({ listPeopleFn });
  await approve();
  await waitFor(() => expect(listPeopleFn).toHaveBeenCalledTimes(2));
  await approve();
  await waitFor(() => expect(listPeopleFn).toHaveBeenCalledTimes(3));

  return { older, newer };
}

describe("ManageAccess lifecycle", () => {
  it("asks for the list once under StrictMode", async () => {
    const listPeopleFn = vi.fn(async () => [bruno]);

    renderPanel({ listPeopleFn, strict: true });

    expect(await screen.findByText("Bruno")).toBeTruthy();
    expect(listPeopleFn).toHaveBeenCalledTimes(1);
  });

  it("keeps the newest list when an older refresh answers later", async () => {
    const { older, newer } = await withTwoRefreshesInFlight();

    await act(async () => newer.resolve([bruno]));
    expect(await screen.findByText("Bruno")).toBeTruthy();

    await act(async () => older.resolve([ana]));
    expect(screen.queryByText("Ana")).toBeNull();
    expect(screen.getByText("Bruno")).toBeTruthy();
  });

  it("ignores the failure of an older refresh", async () => {
    const { older, newer } = await withTwoRefreshesInFlight();

    await act(async () => newer.resolve([bruno]));
    expect(await screen.findByText("Bruno")).toBeTruthy();

    await act(async () => older.reject(new Error("500")));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Bruno")).toBeTruthy();
  });

  it("does not refresh the list when a change finishes after unmount", async () => {
    const change = deferred<Change>();
    const listPeopleFn = vi.fn(async () => [ana]);
    const changeAccessFn = vi.fn(() => change.promise);

    const view = renderPanel({ listPeopleFn, changeAccessFn });

    await approve();
    await waitFor(() => expect(changeAccessFn).toHaveBeenCalledTimes(1));
    view.unmount();

    await act(async () => change.resolve(approved));
    expect(listPeopleFn).toHaveBeenCalledTimes(1);
  });

  it("says when the first list cannot be loaded, without retrying", async () => {
    const listPeopleFn = vi.fn(async () => {
      throw new Error("500");
    });

    renderPanel({ listPeopleFn });

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível carregar os acessos.",
    );
    expect(screen.queryByRole("table")).toBeNull();
    expect(listPeopleFn).toHaveBeenCalledTimes(1);
  });

  it("keeps the last good list when the refresh after a change fails", async () => {
    const listPeopleFn = vi
      .fn<() => Promise<People>>()
      .mockResolvedValueOnce([ana])
      .mockRejectedValueOnce(new Error("500"));

    renderPanel({ listPeopleFn });
    await approve();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível carregar os acessos.",
    );
    expect(screen.getByText("Ana")).toBeTruthy();
  });

  it("keeps a failed change visible through the refresh and offers the actions again", async () => {
    const listPeopleFn = vi
      .fn<() => Promise<People>>()
      .mockResolvedValueOnce([ana])
      .mockResolvedValueOnce([ana, bruno]);

    renderPanel({ listPeopleFn, changeAccessFn: refused });
    await approve();

    // Bruno is only in the refreshed list, so the alert below outlived the refresh.
    expect(await screen.findByText("Bruno")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Não foi possível alterar o acesso.");
    expect(screen.getByRole("button", { name: "Aprovar" })).toHaveProperty("disabled", false);
  });

  it("reports both failures when a change and the refresh after it fail", async () => {
    const listPeopleFn = vi
      .fn<() => Promise<People>>()
      .mockResolvedValueOnce([ana])
      .mockRejectedValueOnce(new Error("500"));

    renderPanel({ listPeopleFn, changeAccessFn: refused });
    await approve();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Não foi possível alterar o acesso nem carregar a lista atualizada.",
      ),
    );
  });

  it("clears a failed change when the next change starts", async () => {
    const retry = deferred<Change>();

    const changeAccessFn = vi
      .fn<() => Promise<Change>>()
      .mockRejectedValueOnce(new Error("409"))
      .mockReturnValueOnce(retry.promise);

    renderPanel({ listPeopleFn: async () => [ana], changeAccessFn });
    await approve();
    expect(await screen.findByRole("alert")).toBeTruthy();

    await approve();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());

    await act(async () => retry.resolve(approved));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("guards a double click before React re-renders", async () => {
    const change = deferred<Change>();
    const changeAccessFn = vi.fn(() => change.promise);

    renderPanel({ listPeopleFn: async () => [ana], changeAccessFn });

    const button = await screen.findByRole("button", { name: "Aprovar" });

    // One outer act defers React's re-render, so the second click still reaches an enabled button
    // and only the synchronous check of the mutation cache can reject it.
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });

    await waitFor(() => expect(button).toHaveProperty("disabled", true));
    await act(async () => change.resolve(approved));
    expect(changeAccessFn).toHaveBeenCalledTimes(1);
  });
});
