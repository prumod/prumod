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
 * lote or a place that the company's radius no longer admits stays on its comment, marked as
 * outside the radius and naming no more than the design allows (a lote: its concurso's title, its
 * distance and the radius; a place: its name). Only the targets inside the radius make marks.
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

    const radiusKm = context.company.radius;

    function loteTarget(id: string): ContextTargetView[] {
      const lote = lotes.get(id);

      if (lote === undefined) return [];

      if (lote.insideRadius) {
        return [
          {
            id,
            name: lote.concursoTitulo,
            label: `Lote ${lote.numero} de «${lote.concursoTitulo}»`,
            outsideRadius: false,
          },
        ];
      }

      const reach =
        lote.distanceKm === null
          ? `raio de ${radiusKm} km`
          : `${lote.distanceKm} km; raio de ${radiusKm} km`;

      return [
        {
          id,
          name: lote.concursoTitulo,
          label: `«${lote.concursoTitulo}» · fora do raio (${reach})`,
          outsideRadius: true,
        },
      ];
    }

    function placeTarget(id: string): ContextTargetView[] {
      const label = placeLabelIn(places, id);

      if (label === undefined) return [];

      return radius.admitsPlace(id)
        ? [{ id, name: label, label, outsideRadius: false }]
        : [{ id, name: label, label: `${label} · fora do raio`, outsideRadius: true }];
    }

    function targetsOf(item: ContextItem): ContextTargetView[] {
      const named =
        item.targets.kind === "lotes"
          ? item.targets.ids.flatMap(loteTarget)
          : item.targets.ids.flatMap(placeTarget);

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
        loteIds: [
          ...new Set(views.filter((view) => view.targetKind === "lotes").flatMap(insideIdsOf)),
        ],
        placeIds: [
          ...new Set(views.filter((view) => view.targetKind === "places").flatMap(insideIdsOf)),
        ],
      },
    };
  }
}

function insideIdsOf(view: ContextItemView) {
  return view.targets.filter((target) => !target.outsideRadius).map((target) => target.id);
}
