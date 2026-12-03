import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { AssistantPanel } from "../assistant/assistantPanel.js";
import { FilterControls } from "./components/filterControls.js";
import type { ViewChange } from "./components/filterControls.js";
import { PlacesFilter } from "./components/placesFilter.js";
import { SearchProfileHeader } from "./components/searchProfile.js";
import { LoteTableView } from "./components/loteTable.js";
import { prunePlaces, togglePlace } from "./discovery.js";
import { DiscoveryView } from "./domain/discoveryView.valueObject.js";
import { presentLoteList } from "./domain/loteList.presenter.js";
import { listLotes } from "./useCases/listLotes/listLotes.functions.js";

const route = getRouteApi("/");

// The first screen of Now: the lotes within the company's radius in one table. The filters and
// the sort are the URL's search; changing them replaces the history entry instead of adding one.
export function DiscoveryPage() {
  const { distanceKm, publicationDate, deadline, estado, placeIds, sort } = route.useSearch();
  const navigate = route.useNavigate();
  const view = DiscoveryView.of({ distanceKm, publicationDate, deadline, estado, placeIds, sort });
  // The places ticked in the location filter. They are in memory, so a reload empties them.
  const [selection, setSelection] = useState<readonly string[]>([]);

  const result = useQuery({
    queryKey: ["listLotes", view.search],
    queryFn: () => listLotes({ data: view.search }),
    placeholderData: keepPreviousData,
  });

  if (result.isPending) return <p>A carregar os lotes…</p>;

  if (result.isError) return <p role="alert">Não foi possível carregar os lotes.</p>;

  const table = presentLoteList(result.data.list);
  const tree = result.data.list.placeTree;
  const ticked = prunePlaces(tree, selection);

  // The change is applied to the search the router holds when it runs, which includes a change
  // still on its way, so two quick changes to different controls both land.
  function change(apply: ViewChange) {
    void navigate({
      search: (latest) => {
        const { distanceKm, publicationDate, deadline, estado, placeIds, sort } = latest;

        const previous = DiscoveryView.of({
          distanceKm,
          publicationDate,
          deadline,
          estado,
          placeIds,
          sort,
        });

        return apply(previous).search;
      },
      replace: apply(view).historyModeFor(view) === "replace",
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <section aria-labelledby="discovery-title" className="min-w-0">
        <h1 id="discovery-title" className="mb-3 text-xl font-semibold">
          Concursos dentro do raio
        </h1>
        <SearchProfileHeader profile={result.data.profile} />
        <FilterControls
          search={view.search}
          radiusKm={result.data.profile.radiusKm}
          onChange={change}
        />
        <PlacesFilter
          tree={tree}
          applied={result.data.list.filters.placeIds}
          selection={ticked}
          onToggle={(placeId) => setSelection(togglePlace(tree, ticked, placeId))}
          onApply={() => {
            change((latest) => latest.filterByPlaces(ticked));
            setSelection([]);
          }}
          onRemove={() => change((latest) => latest.filterByPlaces([]))}
        />
        <p role="status" className="mb-2 text-muted">
          {table.count}
        </p>
        <LoteTableView table={table} />
      </section>
      <AssistantPanel view={view.search} />
    </div>
  );
}
