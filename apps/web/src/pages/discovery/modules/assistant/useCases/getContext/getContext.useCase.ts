import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import {
  placeLabelIn,
  RadiusFilter,
  type CitableConcursoOutcome,
  type FindLotesUseCase,
  type GetCitableConcursoUseCase,
} from "../../../../../../shared/modules/discovery/discovery.js";
import { EMPTY } from "../../../../../../shared/modules/discovery/discovery.js";
import { citableFieldLabels } from "../../domain/CitationSource.value.js";
import type { Citation } from "../../domain/Citation.value.js";
import type { ContextItem } from "../../domain/ContextItem.entity.js";
import type {
  CitationItemView,
  CommentItemView,
  ContextItemView,
  ContextTargetView,
  ContextView,
} from "../../domain/contextView.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";

const collator = new Intl.Collator("pt-PT");

type CitationItem = ContextItem & {
  readonly content: { readonly kind: "citation"; readonly citation: Citation };
};

function isCitation(item: ContextItem): item is CitationItem {
  return item.content.kind === "citation";
}

/**
 * Loads the person's unsent context: their comments, with their lotes and places by name, and
 * their citations, with the origin of each. The company's radius is the only limit. A lote or a
 * place that the radius no longer admits stays on its comment, marked as outside the radius and
 * naming no more than the design allows (a lote: its concurso's title, its distance and the
 * radius; a place: its name). A citation of a concurso outside the radius shows the same, and not
 * its excerpt. Only the targets inside the radius make marks.
 */
export class GetContextUseCase {
  constructor(
    private readonly dependencies: {
      contexts: ContextItemRepository;
      findLotes: FindLotesUseCase;
      places: PlaceCatalogue;
      concursos: GetCitableConcursoUseCase;
    },
  ) {}

  async execute(context: ActionContext<Company>): Promise<ContextView> {
    const { contexts, findLotes, places, concursos } = this.dependencies;
    const items = await contexts.unsentOf(context.company.id, context.actor.userId);

    const comments = items.filter((item) => item.content.kind === "comment");
    const citations = items.filter(isCitation);

    const loteIds = [
      ...new Set(
        comments.flatMap((item) =>
          item.content.kind === "comment" && item.content.targets.kind === "lotes"
            ? item.content.targets.ids
            : [],
        ),
      ),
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
      if (item.content.kind !== "comment") return [];

      const { targets } = item.content;

      const named =
        targets.kind === "lotes"
          ? targets.ids.flatMap(loteTarget)
          : targets.ids.flatMap(placeTarget);

      return named.toSorted((one, other) => collator.compare(one.label, other.label));
    }

    const reads = new Map(
      await Promise.all(
        [...new Set(citations.map((item) => item.content.citation.source.concursoId))].map(
          async (concursoId) => [concursoId, await concursos.execute(context, concursoId)] as const,
        ),
      ),
    );

    const views = items.map((item): ContextItemView => {
      const base = {
        id: item.id,
        author: item.author,
        text: item.text,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      };

      if (isCitation(item)) {
        const read = reads.get(item.content.citation.source.concursoId);

        return citationView(base, item, read, radiusKm);
      }

      if (item.content.kind !== "comment")
        throw new Error("A context item is a comment or a citation.");

      const commentView: CommentItemView = {
        ...base,
        kind: "comment",
        targetKind: item.content.targets.kind,
        targets: targetsOf(item),
      };

      return commentView;
    });

    return {
      items: views,
      marks: {
        loteIds: [
          ...new Set(
            views
              .filter((view): view is CommentItemView => view.kind === "comment")
              .filter((view) => view.targetKind === "lotes")
              .flatMap(insideIdsOf),
          ),
        ],
        placeIds: [
          ...new Set(
            views
              .filter((view): view is CommentItemView => view.kind === "comment")
              .filter((view) => view.targetKind === "places")
              .flatMap(insideIdsOf),
          ),
        ],
      },
    };
  }
}

type Base = Omit<CitationItemView, "kind" | "field" | "origin" | "excerpt" | "outsideRadius">;

/** The citation's view: its origin as the company's radius admits it, and its excerpt when it does. */
function citationView(
  base: Base,
  item: CitationItem,
  read: CitableConcursoOutcome | undefined,
  radiusKm: number,
): CitationItemView {
  const { source, value: excerpt } = item.content.citation;

  const outside = (origin: string): CitationItemView => ({
    ...base,
    kind: "citation",
    field: source.field,
    origin,
    excerpt: null,
    outsideRadius: true,
  });

  if (read === undefined || read.outcome === "notFound") return outside("Concurso já não existe");

  if (read.outcome === "outsideRadius") {
    const reach =
      read.distanceKm === null
        ? `raio de ${radiusKm} km`
        : `${read.distanceKm} km; raio de ${radiusKm} km`;

    return outside(`«${read.titulo}» · fora do raio (${reach})`);
  }

  const { concurso } = read;
  const anuncio = concurso.anuncios.find((each) => each.id === source.anuncioId);

  const lote =
    source.loteId === null ? null : concurso.lotes.find((each) => each.id === source.loteId);

  if (source.loteId !== null && lote === undefined)
    return outside(`«${concurso.titulo}» · fora do raio (raio de ${radiusKm} km)`);

  const parts = [
    concurso.titulo,
    `Anúncio ${anuncio?.numero ?? EMPTY}`,
    ...(lote === undefined || lote === null ? [] : [`lote ${lote.numero}`]),
    citableFieldLabels[source.field],
  ];

  return {
    ...base,
    kind: "citation",
    field: source.field,
    origin: parts.join(" · "),
    excerpt,
    outsideRadius: false,
  };
}

function insideIdsOf(view: CommentItemView) {
  return view.targets.filter((target) => !target.outsideRadius).map((target) => target.id);
}
