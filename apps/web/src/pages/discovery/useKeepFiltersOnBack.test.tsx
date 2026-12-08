// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DiscoveryView, discoverySearchSchema } from "../../shared/modules/discovery/discovery.js";
import { useKeepFiltersOnBack } from "./useKeepFiltersOnBack.js";

// Typical test (risk decision; PRD story 23 «Voltar atrás … não desfaz os filtros nem a ordem»):
// the real router with a memory history, because what matters is how Back meets the entry that a
// filter replaced. The browser scenarios cover the same for the comparison and the sort.

const concurso = "5d3c1b0e-8a4f-4c2e-9b7d-1f6a2e3c4d5e";

const opened = DiscoveryView.openConcurso(DiscoveryView.initial(), concurso).search;

function Discovery() {
  const search = indexRoute.useSearch();

  useKeepFiltersOnBack(DiscoveryView.make(search));

  return null;
}

const rootRoute = createRootRoute();

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: discoverySearchSchema,
  component: Discovery,
});

function mounted() {
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });

  render(<RouterProvider router={router} />);

  return router;
}

/** The consulta and the filter that the router shows once Back has been handled. */
const shownAfterBack = (router: ReturnType<typeof mounted>) => {
  const view = DiscoveryView.make(discoverySearchSchema.parse(router.state.location.search));

  return { consultaId: view.search.consultaId, ...pickFilters(view) };
};

const pickFilters = (view: DiscoveryView) => ({
  distanceKm: view.search.distanceKm,
  sort: view.search.sort,
});

afterEach(cleanup);

describe("Back with a consulta open", () => {
  it("closes the consulta and keeps the filter that was set while it was open", async () => {
    const router = mounted();

    await waitFor(() => expect(router.state.status).toBe("idle"));

    // A consulta opens (pushes an entry) and then the person sets a distance (replaces it).
    await act(() => router.navigate({ to: "/", search: opened }));
    await act(() =>
      router.navigate({ to: "/", search: { ...opened, distanceKm: 30 }, replace: true }),
    );

    await act(async () => router.history.back());

    await waitFor(() =>
      expect(shownAfterBack(router)).toEqual({
        consultaId: undefined,
        distanceKm: 30,
        sort: "publicationDate",
      }),
    );
  });

  it("keeps the sort that was set while a consulta was open", async () => {
    const router = mounted();

    await waitFor(() => expect(router.state.status).toBe("idle"));

    await act(() => router.navigate({ to: "/", search: opened }));
    await act(() =>
      router.navigate({
        to: "/",
        search: { ...opened, sort: "deadline" },
        replace: true,
      }),
    );

    await act(async () => router.history.back());

    await waitFor(() =>
      expect(shownAfterBack(router)).toEqual({
        consultaId: undefined,
        distanceKm: undefined,
        sort: "deadline",
      }),
    );
  });
});
