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

export function subrequestsBeforeLoop(view: DiscoveryView): number {
  const entidadeLookup = view.search.entidadeIds.length > 0 ? 1 : 0;

  return 4 + 1 + 1 + 1 + 2 + entidadeLookup + 2;
}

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
