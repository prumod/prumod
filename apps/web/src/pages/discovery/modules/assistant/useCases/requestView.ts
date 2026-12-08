import type { Company } from "../../../../../shared/modules/company/company.js";
import type { ActionContext } from "../../../../../shared/actions/actions.js";
import {
  DiscoveryView,
  openScreenInputSchema,
  type DiscoveryViewDto,
  type ListLotesUseCase,
  type Screen,
} from "../../../../../shared/modules/discovery/discovery.js";
import type { StoredAssistantStep } from "../domain/conversation.js";

/**
 * The view a request works on: the one the browser sent, without a selection the table does not
 * list. The wire is the browser's word: a lote the table does not list, or a place outside the
 * radius, is no selection (PRD rule 2), so no view action ever works on one. The listing the view
 * shows comes with it, because the turn block reads it.
 */
export async function requestViewOf(
  listLotes: ListLotesUseCase,
  context: ActionContext<Company>,
  wire: DiscoveryViewDto,
) {
  const sent = DiscoveryView.of(wire.search, wire.selection);

  const currentList = (
    await listLotes.execute(
      { company: context.company, now: context.now },
      DiscoveryView.listing(sent),
    )
  ).match({ ok: (value) => value, err: (error: never) => error });

  const view = DiscoveryView.prunePlaceSelection(
    DiscoveryView.pruneSelection(
      sent,
      currentList.groups.flatMap((group) => group.lotes.map((lote) => lote.id)),
    ),
    currentList.placeTree,
  );

  return { view, currentList };
}

/**
 * Subrequests made before the loop starts, counted for GuardedTools' budget: the sign-in before
 * the use case (session, session refresh, access, company: 4 at most), the claim, `load` (one
 * batch), the person's mode, the turn block's listing (2 queries: the lotes and the recolha dates; a third looks up
 * chosen entidades the lotes do not hold), and the first model call with its one retry. A request
 * that reads and renders context items counts those reads on its own.
 */
export function subrequestsBeforeLoop(view: DiscoveryView): number {
  const entidadeLookup = view.search.entidadeIds.length > 0 ? 1 : 0;

  return 4 + 1 + 1 + 1 + 2 + entidadeLookup + 2;
}

/** The screen the last applied `openScreen` step opened, or null when the request opened none. */
export function screenOpenedBy(steps: readonly StoredAssistantStep[]): Screen | null {
  return (
    steps
      .filter((step) => step.action === "openScreen" && step.outcome === "applied")
      .flatMap((step) => {
        const parsed = openScreenInputSchema.safeParse(step.input);

        return parsed.success ? [parsed.data.screen] : [];
      })
      .at(-1) ?? null
  );
}
