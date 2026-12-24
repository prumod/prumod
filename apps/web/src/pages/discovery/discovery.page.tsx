import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AssistantOptions } from "./components/assistantOptions.js";
import { AssistantPanel, type AssistantViewChange } from "./components/assistantPanel.js";
import { ComparisonPanel } from "./components/comparisonPanel.js";
import { ComparisonPlaceholder, ConsultaPlaceholder } from "./components/openPanelPlaceholders.js";
import { DiscoveryLayout } from "./components/discoveryLayout.js";
import { DiscoveryPlaceholder } from "./components/discoveryPlaceholder.js";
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
import { listLotes } from "../../shared/modules/discovery/useCases/listLotes/listLotes.controller.js";
import type { CiteInputDto } from "./modules/assistant/assistant.js";
import { cite } from "./modules/assistant/useCases/cite/cite.controller.js";
import { comment } from "./modules/assistant/useCases/comment/comment.controller.js";
import { getContext } from "./modules/assistant/useCases/getContext/getContext.controller.js";
import { usePageHints } from "../../shared/account/pageHints.js";
import { rememberSizes, sizesIn } from "../../shared/rememberedSizes/rememberedSizes.js";

// The route shows it while the sign-in gate loads, and this page while the listing does.
export { DiscoveryPlaceholder };

type Commenting = "lotes" | "places";

const route = getRouteApi("/");

/** The text that says why the selection cannot be compared (PRD story 23, rule 9). */
const comparisonSizeNotice = "Comparar aceita 2 a 4 lotes";

/** The listing of one search, shared by the table and the assistant's result. */
const listingQuery = (listing: ReturnType<typeof DiscoveryView.listing>) => ({
  queryKey: ["listLotes", listing] as const,
  queryFn: () => listLotes({ data: listing }),
});

/** Whether two selections hold the same lotes, in the same order (the focus does not count). */
const sameLotes = (one: { readonly loteIds: readonly string[] }, other: typeof one) =>
  one.loteIds.join(",") === other.loteIds.join(",");

/** The heights of the loaded page's parts, and the gap that a recolha message opens above the table. */
function loadedSizesOf(content: HTMLElement) {
  const count = content.querySelector("[data-listing-count]")?.getBoundingClientRect();
  const table = content.querySelector("[data-size-name=table]")?.getBoundingClientRect();

  const sizes = sizesIn(content);

  if (count === undefined || table === undefined) return sizes;

  return { ...sizes, "table-gap": table.top - count.bottom };
}

// The first screen of Now: the lotes within the company's radius in one table, and the concurso
// open in the consulta and the comparison open beside it. The filters, the sort, the consulta and
// the comparison are the URL's search. Filters and the sort replace the history entry; opening or
// closing the consulta or the comparison adds one, so Back undoes it. Back only closes or opens the
// consulta and the comparison: `useKeepFiltersOnBack` keeps the filters and the sort as they are.
// Demo offers read-only assistant requests. Both read-only stages hide comments, citations and edits.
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
  const { stage } = usePageHints();
  const writable = !stage.readOnly;
  const demo = stage.demoAssistant;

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

  // The places ticked in the location filter. They are in memory, so a reload empties them.
  const [selection, setRawSelection] = useState<readonly string[]>([]);

  // The lote selection and the expanded groups are in memory too, apart from the places (PRD
  // rule 3). Only the lotes the table shows can stay selected (PRD rule 2).
  const [rawLoteSelection, setRawLoteSelection] = useState(SelectionGestures.empty);

  // Counts the person's changes of the selections, of lotes and of places. The assistant's result
  // waits for a listing read: it applies only if the count is the one it started with.
  const selectionChanges = useRef(0);

  function setSelection(next: readonly string[]) {
    selectionChanges.current += 1;
    setRawSelection(next);
  }

  // The notice about the size of the selection answers the selection it was given: when the
  // selection changes, it goes.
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

  // The marks come from the person's comments; the discovery components receive them as props.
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
  const comparisonOutcome = comparison.data;

  const groups = result.data?.list.groups ?? [];

  const gestures = new SelectionGestures(
    groups
      .filter((group) => expanded.has(group.concursoId))
      .flatMap((group) => group.lotes.map((lote) => lote.id)),
  );

  // The previous listing stays on screen while a new one loads; it must not prune lotes that the
  // new listing has, such as the ones the assistant has just selected.
  const loteSelection =
    result.data === undefined || result.isPlaceholderData
      ? rawLoteSelection
      : gestures.prune(rawLoteSelection);

  // A lote that a filter or a collapsed group hides leaves the selection for good.
  useEffect(() => {
    if (loteSelection === rawLoteSelection) return;

    if (!sameLotes(loteSelection, rawLoteSelection)) setNotice(null);

    setRawLoteSelection(loteSelection);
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
      resetScroll: false,
    });
  }, [outcome, consulta.isFetching, consultaId, navigate]);

  // A comparison with a lote outside the radius, or one that no longer exists, shows why and the
  // URL drops it, replacing the entry (design «Stale ids»). Its refusal waits while it is fetched.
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

  // What the person sees now: the search of the URL and the selections in memory. Read before the
  // early returns below, so a reply to a comment can tell whether the person still sees this view.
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

  const content = useRef<HTMLDivElement>(null);
  const settled = !result.isPlaceholderData && !consulta.isLoading && !comparison.isLoading;

  // What the page measures once everything it opened with is there, the next load's placeholder uses.
  useEffect(() => {
    if (content.current === null || result.data === undefined || !settled) return;

    rememberSizes("discovery", loadedSizesOf(content.current));

    // Kept apart, because it also serves the other concursos after this one closes. The description of
    // an alteração squeezes the rows, so only a concurso with a single anúncio tells their usual height.
    const [anuncio, ...others] = content.current.querySelectorAll("[data-anuncio-row]");

    if (anuncio !== undefined && others.length === 0)
      rememberSizes("anuncio", { anuncio: anuncio.getBoundingClientRect().height });
  }, [result.data, consulta.data, comparison.data, settled]);

  const listingState = listingStatusOf(result);

  if (listingState === "loading") return <DiscoveryPlaceholder />;

  if (listingState === "failed" || result.data === undefined)
    return <p role="alert">Não foi possível carregar os lotes.</p>;

  const table = LoteTableViewModel.fromDomain(result.data.list);

  const tree = result.data.list.placeTree;

  // The change is applied to the search the router holds when it runs, which includes a change
  // still on its way, so two quick changes to different controls both land.
  function change(apply: ViewChange) {
    void navigate({
      search: (latest) => apply(DiscoveryView.make(latest)).search,
      replace: DiscoveryView.historyModeFor(apply(view), view) === "replace",
      resetScroll: false,
    });
  }

  // The assistant's result goes where the person's own change would: the view with the same Back
  // rules (the consulta and the comparison push, filters and the sort replace), the selections,
  // and the screen the assistant opened.
  async function showAssistantView({ view: next, screen }: AssistantViewChange) {
    setRefusal(null);
    setComparisonRefusal(null);
    setNotice(null);
    selectionChanges.current += 1;

    const started = selectionChanges.current;

    // One step at a time, so the second does not cancel the first; the selections follow once the
    // search is the router's, so the table that still shows the old search does not prune them.
    for (const step of DiscoveryView.historyStepsTo(next, shown)) {
      await navigate({
        search: step.search,
        replace: step.replace,
        resetScroll: false,
      });
    }

    // A group the person collapsed opens when the assistant selects one of its lotes: a collapsed
    // group's lotes would leave the selection, and the step said they were selected.
    const selected = new Set(next.selection.loteIds);

    if (selected.size > 0) {
      // A listing that cannot be read leaves the groups as they are: the table shows that failure.
      const listed = await queryClient
        .ensureQueryData(listingQuery(DiscoveryView.listing(next)))
        .catch(() => null);

      // The person may have changed the selection or the view while the listing was read: theirs wins.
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

  /** Whether the address now lists what `view` lists: the filters and the sort are the same. */
  function showsListingOf(view: DiscoveryView) {
    const reached = discoverySearchSchema.safeParse(
      router.parseLocation(router.history.location).search,
    );

    return reached.success && DiscoveryView.sameListing(DiscoveryView.make(reached.data), view);
  }

  function openConcurso(concursoId: string) {
    setRefusal(null);
    setNotice(null);
    change((latest) => DiscoveryView.openConcurso(latest, concursoId));
  }

  // The comparison opens in the order the table shows the lotes, and the selection empties.
  function openComparison(loteIds: readonly string[]) {
    setComparisonRefusal(null);
    setNotice(null);
    setLoteSelection(SelectionGestures.clear(loteSelection));
    change((latest) => DiscoveryView.withComparison(latest, loteIds));
  }

  // «Abrir» and Enter act on one selected lote; after an action the selection is empty.
  function openSelected() {
    const [only, ...others] = loteSelection.loteIds;
    const group = groups.find((each) => each.lotes.some((lote) => lote.id === only));

    if (group === undefined || others.length > 0) return;

    setLoteSelection(SelectionGestures.clear(loteSelection));
    openConcurso(group.concursoId);
  }

  const commentedLoteIds = new Set(context.data?.marks.loteIds);
  const commentedPlaceIds = new Set(context.data?.marks.placeIds);

  const selectedLoteLabels = groups.flatMap((group) =>
    group.lotes
      .filter((lote) => loteSelection.loteIds.includes(lote.id))
      .map((lote) => `Lote ${lote.numero} de «${group.titulo}»`),
  );

  const tickedPlaceLabels = ticked.map((id) => {
    const path = pathTo(tree, id);
    const place = path?.at(-1);

    return place === undefined ? id : placeLabelOf(place, path?.at(-2));
  });

  /** «Enviar ao assistente» with the box's comment: the comment goes to the assistant on its own. */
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

    // The server's sentence for a comment it did not take reaches the person as it is.
    if (!replied.isOk) throw new Error(replied.error.message);

    const reply = replied.value;

    // The reply shows as a request's reply does, when the person still shows the view the comment
    // was sent with. The live view is read before the selection clears, because clearing changes it.
    const toShow = mounted.current ? commentReplyToShow(reply, sent, liveShown.current) : null;

    if (target === "lotes") setLoteSelection(SelectionGestures.clear(loteSelection));
    else setSelection([]);

    setCommenting(null);

    // The selection clears first, so the selection the reply ends with is the one the page keeps.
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

    // A comment is an action on the selection: afterwards the selection is empty (story 26).
    if (target === "lotes") setLoteSelection(SelectionGestures.clear(loteSelection));
    else setSelection([]);

    setCommenting(null);
    await queryClient.invalidateQueries({ queryKey: contextQueryKey });
  }

  // A citation joins the unsent context; the page shows the context list again (PRD story 31).
  async function citeExcerpt(input: CiteInputDto) {
    await cite({ data: input }).catch(async (refusal: Error | Response) => {
      throw await refusalMessage(refusal, "Não foi possível citar o excerto.");
    });

    await queryClient.invalidateQueries({ queryKey: contextQueryKey });
  }

  // «Comparar» and Enter act on 2 to 4 selected lotes; with 5 or more, the page says why it does not.
  function compareSelected() {
    const inTableOrder = groups
      .flatMap((group) => group.lotes.map((lote) => lote.id))
      .filter((id) => loteSelection.loteIds.includes(id));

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
    onClick: (loteId, modifiers) =>
      setLoteSelection(gestures.click(loteSelection, loteId, modifiers)),
    onFocus: (loteId) => setLoteSelection(gestures.focus(loteSelection, loteId)),
    onKey: (key, modifiers) => {
      if (key === "Enter") {
        if (loteSelection.loteIds.length > 1) compareSelected();
        else openSelected();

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
      setExpanded((current) =>
        current.has(concursoId)
          ? new Set([...current].filter((id) => id !== concursoId))
          : new Set([...current, concursoId]),
      ),
  };

  return (
    <DiscoveryLayout
      options={writable ? <AssistantOptions /> : null}
      assistant={
        writable || demo ? (
          <AssistantPanel demo={demo} view={shown} onShow={showAssistantView} />
        ) : null
      }
    >
      <div ref={content}>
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
        {consultaId !== undefined && outcome?.outcome === "shown" ? (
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
          <ConsultaPlaceholder
            concursoId={consultaId}
            group={result.data.list.groups.find((group) => group.concursoId === consultaId)}
            writable={writable}
          />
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
          <ComparisonPlaceholder loteIds={comparisonLoteIds} groups={result.data.list.groups} />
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
        <p role="status" data-listing-count className="mb-2 text-muted">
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
      </div>
    </DiscoveryLayout>
  );
}
