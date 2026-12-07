import { ok, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import {
  placeLabelIn,
  RadiusFilter,
  type CitableConcursoSummary,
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

/** The distance and the radius that an outside lote or concurso names, as the design allows. */
function reachOf(distanceKm: number | null, radiusKm: number) {
  return distanceKm === null
    ? `raio de ${radiusKm} km`
    : `${distanceKm} km; raio de ${radiusKm} km`;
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

  /**
   * The person's unsent items, and the marks of their comments: the ones not sent yet and the ones
   * sent with a message of this conversation (story 30: «a marca vem dos meus comentários, enviados
   * na conversa atual ou por enviar»).
   */
  async execute(context: ActionContext<Company>): Promise<Result<ContextView>> {
    const [unsent, sent] = await Promise.all([
      this.dependencies.contexts.unsentOf(context.company.id, context.actor.userId),
      this.dependencies.contexts.sentOf(context.company.id, context.actor.userId),
    ]);

    const views = await this.viewsOf(context, [...unsent, ...sent]);
    const unsentIds = new Set(unsent.map((item) => item.id));

    return ok({
      items: views.filter((view) => unsentIds.has(view.id)),
      marks: marksOf(views),
    });
  }

  /**
   * The views of the given items, as the company's radius admits them. The send path renders the
   * text the model reads from these, so a lote outside the radius shows the same as on the page.
   */
  async viewsOf(
    context: ActionContext<Company>,
    items: readonly ContextItem[],
  ): Promise<ContextItemView[]> {
    const { findLotes, places, concursos } = this.dependencies;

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

    const { found } = (await findLotes.execute(context, loteIds)).match({
      ok: (value) => value,
      err: (error: never) => error,
    });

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

      return [
        {
          id,
          name: lote.concursoTitulo,
          label: `«${lote.concursoTitulo}» · fora do raio (${reachOf(lote.distanceKm, radiusKm)})`,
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

    // One batched read for every cited concurso: its título, its anúncios and its lotes' places.
    const summaries = new Map(
      (
        await concursos.executeMany(context, [
          ...new Set(citations.map((item) => item.content.citation.source.concursoId)),
        ])
      ).map((summary) => [summary.id, summary] as const),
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
        const summary = summaries.get(item.content.citation.source.concursoId);

        return citationView(base, item, summary, radiusKm);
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

    return views;
  }
}

/** The lotes and places that a comment refers to and the radius admits: only these make marks. */
function marksOf(views: readonly ContextItemView[]): ContextView["marks"] {
  const comments = views.filter((view): view is CommentItemView => view.kind === "comment");

  return {
    loteIds: [
      ...new Set(comments.filter((view) => view.targetKind === "lotes").flatMap(insideIdsOf)),
    ],
    placeIds: [
      ...new Set(comments.filter((view) => view.targetKind === "places").flatMap(insideIdsOf)),
    ],
  };
}

type Base = Omit<CitationItemView, "kind" | "field" | "origin" | "excerpt" | "outsideRadius">;

/**
 * The citation's view: its origin as the company's radius admits it, and its excerpt when it does.
 * A missing concurso or lote reads as gone; an outside concurso or lote shows its title, its
 * distance and the radius, and no excerpt.
 */
function citationView(
  base: Base,
  item: CitationItem,
  summary: CitableConcursoSummary | undefined,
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

  if (summary === undefined) return outside("Concurso já não existe");

  const lote =
    source.loteId === null ? undefined : summary.lotes.find((each) => each.id === source.loteId);

  if (source.loteId !== null && lote === undefined) return outside("Lote já não existe");

  if (lote?.insideRadius === false)
    return outside(`«${summary.titulo}» · fora do raio (${reachOf(lote.distanceKm, radiusKm)})`);

  if (lote === undefined && !summary.lotes.some((each) => each.insideRadius))
    return outside(`«${summary.titulo}» · fora do raio (${reachOf(summary.nearestKm, radiusKm)})`);

  const anuncio = summary.anuncios.find((each) => each.id === source.anuncioId);

  const parts = [
    summary.titulo,
    `Anúncio ${anuncio?.numero ?? EMPTY}`,
    ...(lote === undefined ? [] : [`lote ${lote.numero}`]),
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
