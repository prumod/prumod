import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { listingStatusOf } from "./listingStatus.js";
import { NovoConcursoView, concursoRowIds } from "./prototype/concurso.js";
import { NovoListView, listRowIds } from "./prototype/list.js";
import { prototypeOptions } from "./prototypeSearch.js";
import type { NovoSelection } from "./prototype/parts.js";
import { PrototypeSwitcher } from "./prototype/switcher.js";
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

const listingQuery = (listing: ReturnType<typeof DiscoveryView.listing>) => ({
  queryKey: ["listLotes", listing] as const,
  queryFn: () => fetchListLotes({ data: listing }),
});

const sameLotes = (one: { readonly loteIds: readonly string[] }, other: typeof one) =>
  one.loteIds.join(",") === other.loteIds.join(",");

export function DiscoveryPage() {
  const search = route.useSearch();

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
  } = search;

  const prototype = prototypeOptions(search);
  const concursoScreen = prototype.novo && consultaId !== undefined;

  const navigate = route.useNavigate();
  const router = useRouter();
  const stage = useStageOptions(getSignInOptions);
  const writable = stage?.readOnly === false;
  const demo = stage?.demoAssistant === true;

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
    comparisonLoteIds,
  });

  const [selection, setRawSelection] = useState<readonly string[]>([]);

  const [rawLoteSelection, setRawLoteSelection] = useState(SelectionGestures.empty);

  const selectionChanges = useRef(0);

  function setSelection(next: readonly string[]) {
    selectionChanges.current += 1;
    setRawSelection(next);
  }

  function setLoteSelection(next: typeof rawLoteSelection) {
    selectionChanges.current += 1;

    if (!sameLotes(next, rawLoteSelection)) setNotice(null);

    setRawLoteSelection(next);
  }

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const listing = DiscoveryView.listing(view);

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

  const setCategoria: SetCategoria = (loteId, next) => categoria.mutate([loteId, next]);

  const comparisonOutcome = comparison.data;

  const groups = result.data?.list.groups ?? [];

  const outcome = consulta.data;

  const selectableRows: readonly (readonly string[])[] = !prototype.novo
    ? groups
        .filter((group) => expanded.has(group.concursoId))
        .flatMap((group) => group.lotes.map((lote) => [lote.id]))
    : !prototype.selectInConcurso
      ? listRowIds(groups, expanded, prototype.groupIdentical)
      : concursoScreen && outcome?.outcome === "shown"
        ? concursoRowIds(outcome.concurso, prototype.groupIdentical)
        : [];

  const gestures = new SelectionGestures(selectableRows.flat());
  const rowGestures = new SelectionGestures(selectableRows.map((ids) => ids[0]));
  const rowOf = new Map(selectableRows.map((ids) => [ids[0], ids]));

  function onRows<T extends ReturnType<typeof rowGestures.click> | null>(
    apply: (current: typeof rawLoteSelection) => T,
  ) {
    const next = apply({
      ...loteSelection,
      loteIds: loteSelection.loteIds.filter((id) => rowOf.has(id)),
    });

    if (next === null) return null;

    return { ...next, loteIds: next.loteIds.flatMap((id) => rowOf.get(id) ?? [id]) };
  }

  const loteSelection =
    result.data === undefined || result.isPlaceholderData
      ? rawLoteSelection
      : gestures.prune(rawLoteSelection);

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

  const liveTree = result.data?.list.placeTree;
  const ticked = liveTree === undefined ? selection : prunePlaces(liveTree, selection);

  const shown = DiscoveryView.of(view.search, {
    loteIds: loteSelection.loteIds,
    placeIds: ticked,
  });

  const liveShown = useRef(shown);
  const mounted = useRef(true);

  useEffect(() => {
    liveShown.current = shown;
  });

  useKeepFiltersOnBack(shown);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const listScroll = useRef<number | null>(null);
  const screenTop = useRef<HTMLDivElement>(null);
  const shownOutcome = outcome?.outcome;

  useLayoutEffect(() => {
    if (!prototype.novo) return;

    if (concursoScreen) {
      if ((screenTop.current?.getBoundingClientRect().top ?? 0) < 0)
        screenTop.current?.scrollIntoView();
    } else if (listScroll.current !== null) {
      window.scrollTo(0, listScroll.current);
      listScroll.current = null;
    }
  }, [concursoScreen, consultaId, shownOutcome, prototype.novo]);

  const listingState = listingStatusOf(result);

  if (listingState === "loading") return <p>A carregar os lotes…</p>;

  if (listingState === "failed" || result.data === undefined)
    return <p role="alert">Não foi possível carregar os lotes.</p>;

  const table = LoteTableViewModel.fromDomain(result.data.list);

  const tree = result.data.list.placeTree;

  function change(apply: ViewChange) {
    void navigate({
      search: (latest) => apply(DiscoveryView.make(latest)).search,
      replace: DiscoveryView.historyModeFor(apply(view), view) === "replace",
      resetScroll: false,
    });
  }

  async function showAssistantView({ view: next, screen }: AssistantViewChange) {
    setRefusal(null);
    setComparisonRefusal(null);
    setNotice(null);
    selectionChanges.current += 1;

    const started = selectionChanges.current;

    for (const step of DiscoveryView.historyStepsTo(next, shown)) {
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
  }

  function showsListingOf(view: DiscoveryView) {
    const reached = discoverySearchSchema.safeParse(
      router.parseLocation(router.history.location).search,
    );

    return reached.success && DiscoveryView.sameListing(DiscoveryView.make(reached.data), view);
  }

  function openConcurso(concursoId: string) {
    if (prototype.novo) listScroll.current = window.scrollY;

    setRefusal(null);
    setNotice(null);
    change((latest) => DiscoveryView.openConcurso(latest, concursoId));
  }

  function openComparison(loteIds: readonly string[]) {
    setComparisonRefusal(null);
    setNotice(null);
    setLoteSelection(SelectionGestures.clear(loteSelection));
    change((latest) => DiscoveryView.withComparison(latest, loteIds));
  }

  function openSelected() {
    if (concursoScreen) return;

    const [only, ...others] = loteSelection.loteIds;
    const group = groups.find((each) => each.lotes.some((lote) => lote.id === only));

    if (group === undefined || others.length > 0) return;

    setLoteSelection(SelectionGestures.clear(loteSelection));
    openConcurso(group.concursoId);
  }

  const commentedLoteIds = new Set(context.data?.marks.loteIds);
  const commentedPlaceIds = new Set(context.data?.marks.placeIds);

  const labelled =
    concursoScreen && prototype.selectInConcurso && outcome?.outcome === "shown"
      ? [outcome.concurso]
      : groups;

  const selectedLoteLabels = labelled.flatMap((group) =>
    group.lotes
      .filter((lote) => loteSelection.loteIds.includes(lote.id))
      .map((lote) => `Lote ${lote.numero} de «${group.titulo}»`),
  );

  const tickedPlaceLabels = ticked.map((id) => {
    const path = pathTo(tree, id);
    const place = path?.at(-1);

    return place === undefined ? id : placeLabelOf(place, path?.at(-2));
  });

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

    const toShow = mounted.current ? commentReplyToShow(reply, sent, liveShown.current) : null;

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

  function compareSelected() {
    const listOrder = groups.flatMap((group) => group.lotes.map((lote) => lote.id));

    const inTableOrder = (
      concursoScreen && prototype.selectInConcurso ? selectableRows.flat() : listOrder
    ).filter((id) => loteSelection.loteIds.includes(id));

    const candidate = LoteComparison.make.result(inTableOrder);

    if (candidate.isOk) {
      openComparison(candidate.value.loteIds);

      return;
    }

    setNotice(comparisonSizeNotice);
  }

  const tableSelection: TableSelection = {
    selected: new Set(loteSelection.loteIds),
    focus: loteSelection.focus,
    expanded,
    onClick: (loteId, modifiers) => {
      const next = onRows((current) => rowGestures.click(current, loteId, modifiers));

      if (next !== null) setLoteSelection(next);
    },
    onFocus: (loteId) => setLoteSelection(gestures.focus(loteSelection, loteId)),
    onKey: (key, modifiers) => {
      if (key === "Enter") {
        if (loteSelection.loteIds.length > 1) compareSelected();
        else openSelected();

        return true;
      }

      const next = onRows((current) => rowGestures.key(current, key, modifiers));

      if (next === null) return false;

      setLoteSelection(next);

      return true;
    },
    onDoubleClick: (concursoId) => {
      setLoteSelection(SelectionGestures.clear(loteSelection));
      openConcurso(concursoId);
    },
    onToggleGroup: (concursoId) =>
      setExpanded((current) =>
        current.has(concursoId)
          ? new Set([...current].filter((id) => id !== concursoId))
          : new Set([...current, concursoId]),
      ),
  };

  const novoSelection: NovoSelection = {
    ...tableSelection,
    onExpandAll: (concursoIds) => setExpanded(new Set(concursoIds)),
  };

  const selectionBar =
    loteSelection.loteIds.length === 0 ? null : (
      <SelectionBar
        count={loteSelection.loteIds.length}
        onOpen={concursoScreen ? undefined : openSelected}
        onCompare={compareSelected}
        onComment={writable ? () => setCommenting("lotes") : undefined}
        onClear={() => setLoteSelection(SelectionGestures.clear(loteSelection))}
      />
    );

  const closeConcurso = () => change((latest) => DiscoveryView.closeConcurso(latest));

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
        <div ref={screenTop} />
        {concursoScreen && outcome?.outcome !== "shown" ? (
          <button
            type="button"
            className="m-0 mb-3 border-0 bg-transparent p-0 text-sm text-accent hover:underline"
            onClick={closeConcurso}
          >
            ← Voltar à lista
          </button>
        ) : null}
        {concursoScreen && outcome?.outcome === "shown" ? (
          <NovoConcursoView
            key={outcome.concurso.id}
            concurso={outcome.concurso}
            group={groups.find((group) => group.concursoId === outcome.concurso.id)}
            options={prototype}
            selection={novoSelection}
            selectionBar={selectionBar}
            onBack={closeConcurso}
            onSetCategoria={writable ? setCategoria : undefined}
            onCite={writable ? citeExcerpt : undefined}
            commentedLoteIds={commentedLoteIds}
          />
        ) : null}
        {!prototype.novo && consultaId !== undefined && outcome?.outcome === "shown" ? (
          <ConcursoConsultaView
            panel={ConcursoPanelViewModel.fromDomain(outcome.concurso)}
            onClose={() => change((latest) => DiscoveryView.closeConcurso(latest))}
            onSetCategoria={writable ? setCategoria : undefined}
            onCite={writable ? citeExcerpt : undefined}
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
        {comparisonLoteIds !== undefined && comparisonOutcome?.outcome === "shown" ? (
          <ComparisonPanel
            panel={ComparisonViewModel.fromDomain(comparisonOutcome.lotes)}
            onClose={() => change((latest) => DiscoveryView.closeComparison(latest))}
          />
        ) : null}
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
        <div className={concursoScreen ? "hidden" : "contents"}>
          <FilterControls
            search={view.search}
            radiusKm={result.data.profile.radiusKm}
            entidadeOptions={result.data.list.entidadeOptions}
            categoriaOptions={result.data.list.categoriaOptions}
            onChange={change}
          />
          <PlacesFilter
            tree={tree}
            company={{
              label: result.data.profile.locationLabel,
              location: result.data.profile.location,
              radiusKm: result.data.profile.radiusKm,
            }}
            applied={result.data.list.filters.placeIds}
            selection={ticked}
            commented={commentedPlaceIds}
            onComment={writable ? () => setCommenting("places") : undefined}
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
          {prototype.novo && prototype.selectInConcurso
            ? null
            : concursoScreen
              ? null
              : selectionBar}
          {prototype.novo ? (
            <NovoListView
              groups={groups}
              table={table}
              options={prototype}
              selection={novoSelection}
              onOpen={openConcurso}
              onSetCategoria={writable ? setCategoria : undefined}
              commentedLoteIds={commentedLoteIds}
            />
          ) : (
            <LoteTableView
              table={table}
              onOpen={openConcurso}
              onSetCategoria={writable ? setCategoria : undefined}
              selection={tableSelection}
              commentedLoteIds={commentedLoteIds}
            />
          )}
        </div>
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
        <AssistantPanel demo={demo} view={shown} onShow={showAssistantView} />
      ) : null}
      {prototype.novo ? <div aria-hidden="true" className="h-40 lg:col-span-full" /> : null}
      <PrototypeSwitcher
        search={search}
        onChange={(key, value) =>
          void navigate({
            search: (latest) => ({ ...latest, [key]: value }),
            replace: true,
            resetScroll: false,
          })
        }
      />
    </div>
  );
}
