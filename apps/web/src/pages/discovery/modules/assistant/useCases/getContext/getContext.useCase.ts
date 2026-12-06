import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import {
  placeLabelIn,
  RadiusFilter,
  type FindLotesUseCase,
} from "../../../../../../shared/modules/discovery/discovery.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type { ContextItemView, ContextTargetView, ContextView } from "../../domain/contextView.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";

const collator = new Intl.Collator("pt-PT");

/**
 * Loads the person's unsent comments, their lotes and places by name, and the marks they make. A
 * lote or a place that the company's radius no longer admits is not shown: the comment stays, and
 * names nothing outside the radius.
 */
export class GetContextUseCase {
  constructor(
    private readonly dependencies: {
      contexts: ContextItemRepository;
      findLotes: FindLotesUseCase;
      places: PlaceCatalogue;
    },
  ) {}

  async execute(context: ActionContext<Company>): Promise<ContextView> {
    const { contexts, findLotes, places } = this.dependencies;
    const items = await contexts.unsentOf(context.company.id, context.actor.userId);

    const loteIds = [
      ...new Set(items.flatMap((item) => (item.targets.kind === "lotes" ? item.targets.ids : []))),
    ];

    const { found } = await findLotes.execute(context, loteIds);
    const lotes = new Map(found.map((lote) => [lote.id, lote]));
    const radius = new RadiusFilter(context.company, places);

    function targetsOf(item: ContextItem): ContextTargetView[] {
      const named =
        item.targets.kind === "lotes"
          ? item.targets.ids.flatMap((id): ContextTargetView[] => {
              const lote = lotes.get(id);

              return lote === undefined || !lote.insideRadius
                ? []
                : [
                    {
                      id,
                      name: lote.concursoTitulo,
                      label: `Lote ${lote.numero} de «${lote.concursoTitulo}»`,
                    },
                  ];
            })
          : item.targets.ids.flatMap((id): ContextTargetView[] => {
              const label = placeLabelIn(places, id);

              return label === undefined || !radius.admitsPlace(id)
                ? []
                : [{ id, name: label, label }];
            });

      return named.toSorted((one, other) => collator.compare(one.label, other.label));
    }

    const views = items.map((item): ContextItemView => ({
      id: item.id,
      kind: item.kind,
      author: item.author,
      text: item.text,
      targetKind: item.targets.kind,
      targets: targetsOf(item),
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }));

    return {
      items: views,
      marks: {
        loteIds: [...new Set(views.filter((view) => view.targetKind === "lotes").flatMap(idsOf))],
        placeIds: [...new Set(views.filter((view) => view.targetKind === "places").flatMap(idsOf))],
      },
    };
  }
}

function idsOf(view: ContextItemView) {
  return view.targets.map((target) => target.id);
}
