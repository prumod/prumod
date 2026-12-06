import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AssistantPanel } from "./components/assistantPanel.js";
import { ConcursoConsultaView } from "./components/consultaPanel.js";
import { FilterControls } from "./components/filterControls.js";
import type { ViewChange } from "./components/filterControls.js";
import { PlacesFilter } from "./components/placesFilter.js";
import { SearchProfileHeader } from "./components/searchProfile.js";
import { LoteTableView } from "./components/loteTable.js";
import type { TableSelection } from "./components/loteTable.js";
import { SelectionBar } from "./components/selection/selectionBar.js";
import { SelectionGestures } from "./components/selection/SelectionGestures.js";
import { prunePlaces, togglePlace } from "../../shared/modules/discovery/discovery.js";
import { DiscoveryView } from "../../shared/modules/discovery/discovery.js";
import {
  ConcursoPanelViewModel,
  concursoRefusalText,
} from "./viewModels/concursoPanel.viewModel.js";
import { LoteTableViewModel } from "./viewModels/loteTable.viewModel.js";
import { getConcurso } from "../../shared/modules/discovery/useCases/getConcurso/getConcurso.controller.js";
import { setLoteCategoria } from "../../shared/modules/discovery/useCases/setLoteCategoria/setLoteCategoria.controller.js";
import type { SetCategoria } from "./components/loteCategoria.js";
import { listLotes } from "../../shared/modules/discovery/useCases/listLotes/listLotes.controller.js";

const route = getRouteApi("/");

// The first screen of Now: the lotes within the company's radius in one table, and the concurso
// open in the consulta. The filters, the sort and the consulta are the URL's search. Filters and
// the sort replace the history entry; opening or closing the consulta adds one, so Back closes it.
export function DiscoveryPage() {
  const {
    distanceKm,
    publicationDate,
    deadline,
    estado,
    valor,
    entidadeIds,
    categorias,
    placeIds,
    sort,
    consultaId,
  } = route.useSearch();

  const navigate = route.useNavigate();

  const view = DiscoveryView.make({
    distanceKm,
    publicationDate,
    deadline,
    estado,
    valor,
    entidadeIds,
    categorias,
    placeIds,
    sort,
    consultaId,
  });

  // The places ticked in the location filter. They are in memory, so a reload empties them.
  const [selection, setSelection] = useState<readonly string[]>([]);

  // The lote selection and the collapsed groups are in memory too, apart from the places (PRD
  // rule 3). Only the lotes the table shows can stay selected (PRD rule 2).
  const [rawLoteSelection, setLoteSelection] = useState(SelectionGestures.empty);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const listing = DiscoveryView.listing(view);

  const result = useQuery({
    queryKey: ["listLotes", listing],
    queryFn: () => listLotes({ data: listing }),
    placeholderData: keepPreviousData,
  });

  const consulta = useQuery({
    queryKey: ["getConcurso", consultaId],
    queryFn: () => getConcurso({ data: { concursoId: consultaId ?? "" } }),
    enabled: consultaId !== undefined,
  });

  const [refusal, setRefusal] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // The company's categoria of a lote changes the table, the filter and the consulta alike, so
  // both reads are fetched again; a refusal shows why, such as a lote outside the radius.
  const categoria = useMutation({
    mutationFn: (change: Parameters<SetCategoria>) =>
      setLoteCategoria({ data: { loteId: change[0], categoria: change[1] } }),
    onSuccess: async (output) => {
      setRefusal(output.outcome === "refused" ? output.message : null);
      await queryClient.invalidateQueries({ queryKey: ["listLotes"] });
      await queryClient.invalidateQueries({ queryKey: ["getConcurso"] });
    },
    onError: () => setRefusal("Não foi possível guardar a categoria do lote."),
  });

  const setCategoria: SetCategoria = (loteId, next) => categoria.mutate([loteId, next]);
  const outcome = consulta.data;

  const groups = result.data?.list.groups ?? [];

  const gestures = new SelectionGestures(
    groups
      .filter((group) => !collapsed.has(group.concursoId))
      .flatMap((group) => group.lotes.map((lote) => lote.id)),
  );

  const loteSelection =
    result.data === undefined ? rawLoteSelection : gestures.prune(rawLoteSelection);

  // A lote that a filter or a collapsed group hides leaves the selection for good.
  useEffect(() => {
    if (loteSelection !== rawLoteSelection) setLoteSelection(loteSelection);
  }, [loteSelection, rawLoteSelection]);

  // A concurso that does not open shows why, and the URL drops it (design «Stale ids»). The
  // message stays after the field is gone; a concurso that opens clears it. While the concurso is
  // being fetched again, the outcome is the stored one from an earlier opening: it waits.
  useEffect(() => {
    if (outcome === undefined || consulta.isFetching) return;

    if (outcome.outcome === "shown") {
      setRefusal(null);

      return;
    }

    setRefusal(concursoRefusalText(outcome));

    // The refusal belongs to the concurso it answered; a newer consulta opened meanwhile stays.
    void navigate({
      search: (latest) =>
        latest.consultaId === consultaId
          ? DiscoveryView.withConsultaOutcome(DiscoveryView.make(latest), outcome).search
          : latest,
      replace: true,
    });
  }, [outcome, consulta.isFetching, consultaId, navigate]);

  if (result.isPending) return <p>A carregar os lotes…</p>;

  if (result.isError) return <p role="alert">Não foi possível carregar os lotes.</p>;

  const table = LoteTableViewModel.fromDomain(result.data.list);
  const tree = result.data.list.placeTree;
  const ticked = prunePlaces(tree, selection);

  // The change is applied to the search the router holds when it runs, which includes a change
  // still on its way, so two quick changes to different controls both land.
  function change(apply: ViewChange) {
    void navigate({
      search: (latest) => apply(DiscoveryView.make(latest)).search,
      replace: DiscoveryView.historyModeFor(apply(view), view) === "replace",
    });
  }

  function openConcurso(concursoId: string) {
    setRefusal(null);
    change((latest) => DiscoveryView.openConcurso(latest, concursoId));
  }

  // «Abrir» and Enter act on one selected lote; after an action the selection is empty.
  function openSelected() {
    const [only, ...others] = loteSelection.loteIds;
    const group = groups.find((each) => each.lotes.some((lote) => lote.id === only));

    if (group === undefined || others.length > 0) return;

    setLoteSelection(SelectionGestures.clear(loteSelection));
    openConcurso(group.concursoId);
  }

  const tableSelection: TableSelection = {
    selected: new Set(loteSelection.loteIds),
    focus: loteSelection.focus,
    collapsed,
    onClick: (loteId, modifiers) =>
      setLoteSelection(gestures.click(loteSelection, loteId, modifiers)),
    onFocus: (loteId) => setLoteSelection(gestures.focus(loteSelection, loteId)),
    onKey: (key, modifiers) => {
      if (key === "Enter") {
        openSelected();

        return true;
      }

      const next = gestures.key(loteSelection, key, modifiers);

      if (next === null) return false;

      setLoteSelection(next);

      return true;
    },
    onDoubleClick: (concursoId) => {
      setLoteSelection(SelectionGestures.clear(loteSelection));
      openConcurso(concursoId);
    },
    onToggleGroup: (concursoId) =>
      setCollapsed((current) =>
        current.has(concursoId)
          ? new Set([...current].filter((id) => id !== concursoId))
          : new Set([...current, concursoId]),
      ),
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <section aria-labelledby="discovery-title" className="min-w-0">
        <h1 id="discovery-title" className="mb-3 text-xl font-semibold">
          Concursos dentro do raio
        </h1>
        <SearchProfileHeader profile={result.data.profile} />
        {refusal === null ? null : (
          <p role="alert" className="mb-4 text-amber">
            {refusal}
          </p>
        )}
        {consultaId !== undefined && outcome?.outcome === "shown" ? (
          <ConcursoConsultaView
            panel={ConcursoPanelViewModel.fromDomain(outcome.concurso)}
            onClose={() => change((latest) => DiscoveryView.closeConcurso(latest))}
            onSetCategoria={setCategoria}
          />
        ) : null}
        {consultaId !== undefined && consulta.isError ? (
          <p role="alert" className="mb-4 text-amber">
            Não foi possível carregar o concurso.
          </p>
        ) : null}
        {consultaId !== undefined && consulta.isPending ? (
          <p role="status" className="mb-4 text-muted">
            A carregar o concurso…
          </p>
        ) : null}
        <FilterControls
          search={view.search}
          radiusKm={result.data.profile.radiusKm}
          entidadeOptions={result.data.list.entidadeOptions}
          categoriaOptions={result.data.list.categoriaOptions}
          onChange={change}
        />
        <PlacesFilter
          tree={tree}
          applied={result.data.list.filters.placeIds}
          selection={ticked}
          onToggle={(placeId) => setSelection(togglePlace(tree, ticked, placeId))}
          onApply={() => {
            change((latest) => DiscoveryView.filterByPlaces(latest, ticked));
            setSelection([]);
          }}
          onRemove={() => change((latest) => DiscoveryView.filterByPlaces(latest, []))}
        />
        <p role="status" className="mb-2 text-muted">
          {table.count}
        </p>
        {loteSelection.loteIds.length === 0 ? null : (
          <SelectionBar
            count={loteSelection.loteIds.length}
            onOpen={openSelected}
            onClear={() => setLoteSelection(SelectionGestures.clear(loteSelection))}
          />
        )}
        <LoteTableView
          table={table}
          onOpen={openConcurso}
          onSetCategoria={setCategoria}
          selection={tableSelection}
        />
      </section>
      <AssistantPanel view={view.search} />
    </div>
  );
}
