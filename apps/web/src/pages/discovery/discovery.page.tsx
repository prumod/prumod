import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AssistantOptions } from "./components/assistantOptions.js";
import { AssistantPanel, type AssistantViewChange } from "./components/assistantPanel.js";
import { ComparisonPanel } from "./components/comparisonPanel.js";
import { ConcursoConsultaView } from "./components/consultaPanel.js";
import { FilterControls } from "./components/filterControls.js";
import type { ViewChange } from "./components/filterControls.js";
import { CommentBox } from "./components/context/commentBox.js";
import { contextQueryKey } from "./components/context/contextList.js";
import { refusalMessage } from "./components/context/refusalMessage.js";
import { commentReplyToShow } from "./components/assistantAnswers.js";
import { sendCommentToAssistant } from "./components/assistantCommentSend.js";
import { PlacesFilter } from "./components/placesFilter.js";
import { SearchProfileHeader } from "./components/searchProfile.js";
import { LoteTableView } from "./components/loteTable.js";
import type { TableSelection } from "./components/loteTable.js";
import { SelectionBar } from "./components/selection/selectionBar.js";
import { SelectionGestures } from "./components/selection/SelectionGestures.js";
import type { LoteSelection, Modifiers } from "./components/selection/SelectionGestures.js";
import { listingStatusOf } from "./listingStatus.js";
import { useKeepFiltersOnBack } from "./useKeepFiltersOnBack.js";
import {
  pathTo,
  placeLabelOf,
  prunePlaces,
  togglePlace,
} from "../../shared/modules/discovery/discovery.js";
import {
  DiscoveryView,
  LoteComparison,
  discoverySearchSchema,
} from "../../shared/modules/discovery/discovery.js";
import type { LoteList } from "../../shared/modules/discovery/discovery.js";
import {
  ConcursoPanelViewModel,
  concursoRefusalText,
} from "./viewModels/concursoPanel.viewModel.js";
import { ComparisonViewModel, comparisonRefusalText } from "./viewModels/comparison.viewModel.js";
import { LoteTableViewModel } from "./viewModels/loteTable.viewModel.js";
import { getComparison } from "../../shared/modules/discovery/useCases/getComparison/getComparison.controller.js";
import { getConcurso } from "../../shared/modules/discovery/useCases/getConcurso/getConcurso.controller.js";
import { setLoteCategoria } from "../../shared/modules/discovery/useCases/setLoteCategoria/setLoteCategoria.controller.js";
import type { SetCategoria } from "./components/loteCategoria.js";
import { fetchListLotes } from "../../shared/modules/discovery/useCases/listLotes/listLotes.controller.js";
import type { CiteInputDto } from "./modules/assistant/assistant.js";
import { cite } from "./modules/assistant/useCases/cite/cite.controller.js";
import { comment } from "./modules/assistant/useCases/comment/comment.controller.js";
import { getContext } from "./modules/assistant/useCases/getContext/getContext.controller.js";
import { useStageOptions } from "../../shared/account/stageOptions.js";
import { getSignInOptions } from "../../shared/modules/access/useCases/getSignInOptions/getSignInOptions.controller.js";

type Commenting = "lotes" | "places";

const route = getRouteApi("/");

const comparisonSizeNotice = "Comparar aceita 2 a 4 lotes";

const emptyGroups: LoteList["groups"] = [];

const listingQuery = (listing: ReturnType<typeof DiscoveryView.listing>) => ({
  queryKey: ["listLotes", listing] as const,
  queryFn: () => fetchListLotes({ data: listing }),
});

const sameLotes = (one: { readonly loteIds: readonly string[] }, other: typeof one) =>
  one.loteIds.join(",") === other.loteIds.join(",");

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
    comparisonLoteIds,
  } = route.useSearch();

  const navigate = route.useNavigate();
  const router = useRouter();
  const stage = useStageOptions(getSignInOptions);
  const writable = stage?.readOnly === false;
  const demo = stage?.demoAssistant === true;

  const view = useMemo(
    () =>
      DiscoveryView.make({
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
        comparisonLoteIds,
      }),
    [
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
      comparisonLoteIds,
    ],
  );

  const [selection, setRawSelection] = useState<readonly string[]>([]);

  const [rawLoteSelection, setRawLoteSelection] = useState(SelectionGestures.empty);

  const selectionChanges = useRef(0);

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const listing = useMemo(() => DiscoveryView.listing(view), [view]);

  const result = useQuery({
    ...listingQuery(listing),
    placeholderData: keepPreviousData,
  });

  const consulta = useQuery({
    queryKey: ["getConcurso", consultaId],
    queryFn: () => getConcurso({ data: { concursoId: consultaId ?? "" } }),
    enabled: consultaId !== undefined,
  });

  const queryClient = useQueryClient();

  const context = useQuery({
    queryKey: contextQueryKey,
    queryFn: () => getContext(),
    enabled: writable,
  });

  const [commenting, setCommenting] = useState<Commenting | null>(null);

  const comparisonKey = (comparisonLoteIds ?? []).join(",");

  const comparison = useQuery({
    queryKey: ["getComparison", comparisonKey],
    queryFn: () => getComparison({ data: { loteIds: comparisonLoteIds ?? [] } }),
    enabled: comparisonLoteIds !== undefined,
  });

  const [refusal, setRefusal] = useState<string | null>(null);
  const [comparisonRefusal, setComparisonRefusal] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  const mutateCategoria = categoria.mutate;

  const setCategoria = useCallback<SetCategoria>(
    (loteId, next) => mutateCategoria([loteId, next]),
    [mutateCategoria],
  );

  const outcome = consulta.data;
  const comparisonOutcome = comparison.data;
  const list = result.data?.list;
  const profile = result.data?.profile;
  const groups = list?.groups ?? emptyGroups;

  const gestures = useMemo(
    () =>
      new SelectionGestures(
        groups
          .filter((group) => expanded.has(group.concursoId))
          .flatMap((group) => group.lotes.map((lote) => lote.id)),
      ),
    [groups, expanded],
  );

  const loteSelection = useMemo(
    () =>
      result.data === undefined || result.isPlaceholderData
        ? rawLoteSelection
        : gestures.prune(rawLoteSelection),
    [result.data, result.isPlaceholderData, gestures, rawLoteSelection],
  );

  useEffect(() => {
    if (loteSelection === rawLoteSelection) return;

    if (!sameLotes(loteSelection, rawLoteSelection)) setNotice(null);

    setRawLoteSelection(loteSelection);
  }, [loteSelection, rawLoteSelection]);

  useEffect(() => {
    if (outcome === undefined || consulta.isFetching) return;

    if (outcome.outcome === "shown") {
      setRefusal(null);

      return;
    }

    setRefusal(concursoRefusalText(outcome));

    void navigate({
      search: (latest) =>
        latest.consultaId === consultaId
          ? DiscoveryView.withConsultaOutcome(DiscoveryView.make(latest), outcome).search
          : latest,
      replace: true,
      resetScroll: false,
    });
  }, [outcome, consulta.isFetching, consultaId, navigate]);

  useEffect(() => {
    if (comparisonOutcome === undefined || comparison.isFetching) return;

    if (comparisonOutcome.outcome === "shown") {
      setComparisonRefusal(null);

      return;
    }

    setComparisonRefusal(comparisonRefusalText(comparisonOutcome));

    void navigate({
      search: (latest) =>
        (latest.comparisonLoteIds ?? []).join(",") === comparisonKey
          ? DiscoveryView.closeComparison(DiscoveryView.make(latest)).search
          : latest,
      replace: true,
      resetScroll: false,
    });
  }, [comparisonOutcome, comparison.isFetching, comparisonKey, navigate]);

  const liveTree = list?.placeTree;

  const ticked = useMemo(
    () => (liveTree === undefined ? selection : prunePlaces(liveTree, selection)),
    [liveTree, selection],
  );

  const shown = useMemo(
    () =>
      DiscoveryView.of(view.search, {
        loteIds: loteSelection.loteIds,
        placeIds: ticked,
      }),
    [view.search, loteSelection.loteIds, ticked],
  );

  const latest = useRef({
    view,
    shown,
    groups,
    gestures,
    loteSelection,
    rawLoteSelection,
    liveTree,
    ticked,
  });

  const mounted = useRef(true);

  useLayoutEffect(() => {
    latest.current = {
      view,
      shown,
      groups,
      gestures,
      loteSelection,
      rawLoteSelection,
      liveTree,
      ticked,
    };
  });

  useKeepFiltersOnBack(shown);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const setSelection = useCallback((next: readonly string[]) => {
    selectionChanges.current += 1;
    setRawSelection(next);
  }, []);

  const setLoteSelection = useCallback((next: LoteSelection) => {
    if (next === latest.current.rawLoteSelection) return;

    selectionChanges.current += 1;

    if (!sameLotes(next, latest.current.rawLoteSelection)) setNotice(null);

    setRawLoteSelection(next);
  }, []);

  const change = useCallback(
    (apply: ViewChange) => {
      const currentView = latest.current.view;

      void navigate({
        search: (current) => apply(DiscoveryView.make(current)).search,
        replace: DiscoveryView.historyModeFor(apply(currentView), currentView) === "replace",
        resetScroll: false,
      });
    },
    [navigate],
  );

  const showsListingOf = useCallback(
    (target: DiscoveryView) => {
      const reached = discoverySearchSchema.safeParse(
        router.parseLocation(router.history.location).search,
      );

      return reached.success && DiscoveryView.sameListing(DiscoveryView.make(reached.data), target);
    },
    [router],
  );

  const showAssistantView = useCallback(
    async ({ view: next, screen }: AssistantViewChange) => {
      setRefusal(null);
      setComparisonRefusal(null);
      setNotice(null);
      selectionChanges.current += 1;

      const started = selectionChanges.current;

      for (const step of DiscoveryView.historyStepsTo(next, latest.current.shown)) {
        await navigate({
          search: step.search,
          replace: step.replace,
          resetScroll: false,
        });
      }

      const selected = new Set(next.selection.loteIds);

      if (selected.size > 0) {
        const listed = await queryClient
          .ensureQueryData(listingQuery(DiscoveryView.listing(next)))
          .catch(() => null);

        if (selectionChanges.current !== started || !showsListingOf(next)) return;

        const holding = new Set(
          (listed?.list.groups ?? [])
            .filter((group) => group.lotes.some((lote) => selected.has(lote.id)))
            .map((group) => group.concursoId),
        );

        setExpanded((current) => new Set([...current, ...holding]));
      }

      setLoteSelection(SelectionGestures.of(next.selection.loteIds));
      setSelection(next.selection.placeIds);

      if (screen === "empresa") await navigate({ to: "/empresa" });
    },
    [navigate, queryClient, showsListingOf, setLoteSelection, setSelection],
  );

  const openConcurso = useCallback(
    (concursoId: string) => {
      setRefusal(null);
      setNotice(null);
      change((current) => DiscoveryView.openConcurso(current, concursoId));
    },
    [change],
  );

  const openComparison = useCallback(
    (loteIds: readonly string[]) => {
      setComparisonRefusal(null);
      setNotice(null);
      setLoteSelection(SelectionGestures.clear(latest.current.loteSelection));
      change((current) => DiscoveryView.withComparison(current, loteIds));
    },
    [change, setLoteSelection],
  );

  const openSelected = useCallback(() => {
    const { loteSelection: currentSelection, groups: currentGroups } = latest.current;
    const [only, ...others] = currentSelection.loteIds;
    const group = currentGroups.find((each) => each.lotes.some((lote) => lote.id === only));

    if (group === undefined || others.length > 0) return;

    setLoteSelection(SelectionGestures.clear(currentSelection));
    openConcurso(group.concursoId);
  }, [openConcurso, setLoteSelection]);

  const compareSelected = useCallback(() => {
    const { loteSelection: currentSelection, groups: currentGroups } = latest.current;

    const inTableOrder = currentGroups
      .flatMap((group) => group.lotes.map((lote) => lote.id))
      .filter((id) => currentSelection.loteIds.includes(id));

    const candidate = LoteComparison.make.result(inTableOrder);

    if (candidate.isOk) {
      openComparison(candidate.value.loteIds);

      return;
    }

    setNotice(comparisonSizeNotice);
  }, [openComparison]);

  const handleTableClick = useCallback(
    (loteId: string, modifiers: Modifiers) => {
      setLoteSelection(
        latest.current.gestures.click(latest.current.loteSelection, loteId, modifiers),
      );
    },
    [setLoteSelection],
  );

  const handleTableFocus = useCallback(
    (loteId: string) => {
      setLoteSelection(latest.current.gestures.focus(latest.current.loteSelection, loteId));
    },
    [setLoteSelection],
  );

  const handleTableKey = useCallback(
    (key: string, modifiers: Modifiers) => {
      const { loteSelection: currentSelection, gestures: currentGestures } = latest.current;

      if (key === "Enter") {
        if (currentSelection.loteIds.length > 1) compareSelected();
        else openSelected();

        return true;
      }

      const next = currentGestures.key(currentSelection, key, modifiers);

      if (next === null) return false;

      setLoteSelection(next);

      return true;
    },
    [compareSelected, openSelected, setLoteSelection],
  );

  const handleTableDoubleClick = useCallback(
    (concursoId: string) => {
      setLoteSelection(SelectionGestures.clear(latest.current.loteSelection));
      openConcurso(concursoId);
    },
    [openConcurso, setLoteSelection],
  );

  const handleToggleGroup = useCallback((concursoId: string) => {
    setExpanded((current) =>
      current.has(concursoId)
        ? new Set([...current].filter((id) => id !== concursoId))
        : new Set([...current, concursoId]),
    );
  }, []);

  const handleCommentPlaces = useCallback(() => setCommenting("places"), []);

  const handleTogglePlace = useCallback(
    (placeId: string) => {
      const currentTree = latest.current.liveTree;

      if (currentTree === undefined) return;

      setSelection(togglePlace(currentTree, latest.current.ticked, placeId));
    },
    [setSelection],
  );

  const handleApplyPlaces = useCallback(() => {
    const chosen = latest.current.ticked;

    change((current) => DiscoveryView.filterByPlaces(current, chosen));
    setSelection([]);
  }, [change, setSelection]);

  const handleRemovePlaces = useCallback(
    () => change((current) => DiscoveryView.filterByPlaces(current, [])),
    [change],
  );

  const getView = useCallback(() => latest.current.shown, []);

  const table = useMemo(
    () => (list === undefined ? null : LoteTableViewModel.fromDomain(list)),
    [list],
  );

  const commentedLoteIds = useMemo(
    () => new Set(context.data?.marks.loteIds),
    [context.data?.marks.loteIds],
  );

  const commentedPlaceIds = useMemo(
    () => new Set(context.data?.marks.placeIds),
    [context.data?.marks.placeIds],
  );

  const company = useMemo(
    () =>
      profile === undefined
        ? null
        : {
            label: profile.locationLabel,
            location: profile.location,
            radiusKm: profile.radiusKm,
          },
    [profile],
  );

  const selectedLoteIds = useMemo(() => new Set(loteSelection.loteIds), [loteSelection.loteIds]);

  const tableSelection = useMemo<TableSelection>(
    () => ({
      selected: selectedLoteIds,
      focus: loteSelection.focus,
      expanded,
      onClick: handleTableClick,
      onFocus: handleTableFocus,
      onKey: handleTableKey,
      onDoubleClick: handleTableDoubleClick,
      onToggleGroup: handleToggleGroup,
    }),
    [
      selectedLoteIds,
      loteSelection.focus,
      expanded,
      handleTableClick,
      handleTableFocus,
      handleTableKey,
      handleTableDoubleClick,
      handleToggleGroup,
    ],
  );

  const consultaPanel = useMemo(
    () =>
      consultaId !== undefined && outcome?.outcome === "shown"
        ? ConcursoPanelViewModel.fromDomain(outcome.concurso)
        : null,
    [consultaId, outcome],
  );

  const comparisonPanel = useMemo(
    () =>
      comparisonLoteIds !== undefined && comparisonOutcome?.outcome === "shown"
        ? ComparisonViewModel.fromDomain(comparisonOutcome.lotes)
        : null,
    [comparisonLoteIds, comparisonOutcome],
  );

  const listingState = listingStatusOf(result);

  if (listingState === "loading") return <p>A carregar os lotes…</p>;

  if (listingState === "failed" || result.data === undefined || table === null || company === null)
    return <p role="alert">Não foi possível carregar os lotes.</p>;

  const tree = result.data.list.placeTree;

  const selectedLoteLabels =
    commenting === "lotes"
      ? groups.flatMap((group) =>
          group.lotes
            .filter((lote) => loteSelection.loteIds.includes(lote.id))
            .map((lote) => `Lote ${lote.numero} de «${group.titulo}»`),
        )
      : [];

  const tickedPlaceLabels =
    commenting === "places"
      ? ticked.map((id) => {
          const path = pathTo(tree, id);
          const place = path?.at(-1);

          return place === undefined ? id : placeLabelOf(place, path?.at(-2));
        })
      : [];

  async function sendComment(target: Commenting, text: string) {
    const sent = shown;

    const input =
      target === "lotes"
        ? { loteIds: [...loteSelection.loteIds], text }
        : { placeIds: [...ticked], text };

    const replied = await sendCommentToAssistant(queryClient, sent, input).catch(
      async (refusal: Error | Response) => {
        throw await refusalMessage(refusal, "Não foi possível enviar o comentário.");
      },
    );

    if (!replied.isOk) throw new Error(replied.error.message);

    const reply = replied.value;

    const toShow = mounted.current ? commentReplyToShow(reply, sent, latest.current.shown) : null;

    if (target === "lotes") setLoteSelection(SelectionGestures.clear(loteSelection));
    else setSelection([]);

    setCommenting(null);

    if (toShow !== null) await showAssistantView(toShow);
  }

  async function saveComment(target: Commenting, text: string) {
    const input =
      target === "lotes"
        ? { loteIds: [...loteSelection.loteIds], text }
        : { placeIds: [...ticked], text };

    await comment({ data: input }).catch(async (refusal: Error | Response) => {
      throw await refusalMessage(refusal, "Não foi possível guardar o comentário.");
    });

    if (target === "lotes") setLoteSelection(SelectionGestures.clear(loteSelection));
    else setSelection([]);

    setCommenting(null);
    await queryClient.invalidateQueries({ queryKey: contextQueryKey });
  }

  async function citeExcerpt(input: CiteInputDto) {
    await cite({ data: input }).catch(async (refusal: Error | Response) => {
      throw await refusalMessage(refusal, "Não foi possível citar o excerto.");
    });

    await queryClient.invalidateQueries({ queryKey: contextQueryKey });
  }

  return (
    <div
      className={
        writable || demo
          ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start"
          : "grid gap-4"
      }
    >
      <section aria-labelledby="discovery-title" className="min-w-0">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h1 id="discovery-title" className="m-0 text-xl font-semibold">
            Concursos dentro do raio
          </h1>
          {writable ? <AssistantOptions /> : null}
        </div>
        <SearchProfileHeader profile={result.data.profile} />
        {refusal === null ? null : (
          <p role="alert" className="mb-4 text-amber">
            {refusal}
          </p>
        )}
        {comparisonRefusal === null ? null : (
          <p role="alert" className="mb-4 text-amber">
            {comparisonRefusal}
          </p>
        )}
        {notice === null ? null : (
          <p role="alert" className="mb-4 text-amber">
            {notice}
          </p>
        )}
        {consultaPanel === null ? null : (
          <ConcursoConsultaView
            panel={consultaPanel}
            onClose={() => change((current) => DiscoveryView.closeConcurso(current))}
            onSetCategoria={writable ? setCategoria : undefined}
            onCite={writable ? citeExcerpt : undefined}
          />
        )}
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
        {comparisonPanel === null ? null : (
          <ComparisonPanel
            panel={comparisonPanel}
            onClose={() => change((current) => DiscoveryView.closeComparison(current))}
          />
        )}
        {comparisonLoteIds !== undefined && comparison.isError ? (
          <p role="alert" className="mb-4 text-amber">
            Não foi possível comparar os lotes.
          </p>
        ) : null}
        {comparisonLoteIds !== undefined && comparison.isPending ? (
          <p role="status" className="mb-4 text-muted">
            A comparar os lotes…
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
          company={company}
          applied={result.data.list.filters.placeIds}
          selection={ticked}
          commented={commentedPlaceIds}
          onComment={writable ? handleCommentPlaces : undefined}
          onToggle={handleTogglePlace}
          onApply={handleApplyPlaces}
          onRemove={handleRemovePlaces}
        />
        <p role="status" className="mb-2 text-muted">
          {table.count}
        </p>
        {loteSelection.loteIds.length === 0 ? null : (
          <SelectionBar
            count={loteSelection.loteIds.length}
            onOpen={openSelected}
            onCompare={compareSelected}
            onComment={writable ? () => setCommenting("lotes") : undefined}
            onClear={() => setLoteSelection(SelectionGestures.clear(loteSelection))}
          />
        )}
        <LoteTableView
          table={table}
          onOpen={openConcurso}
          onSetCategoria={writable ? setCategoria : undefined}
          selection={tableSelection}
          commentedLoteIds={commentedLoteIds}
        />
        {commenting === null || !writable ? null : (
          <CommentBox
            title={commenting === "lotes" ? "Comentar lotes" : "Comentar locais"}
            about={commenting === "lotes" ? selectedLoteLabels : tickedPlaceLabels}
            initialText=""
            sendToAssistant={(text) => sendComment(commenting, text)}
            onSave={(text) => saveComment(commenting, text)}
            onCancel={() => setCommenting(null)}
          />
        )}
      </section>
      {writable || demo ? (
        <AssistantPanel demo={demo} getView={getView} onShow={showAssistantView} />
      ) : null}
    </div>
  );
}
