import { categoriaOfCpv, POR_CLASSIFICAR } from "@prumod/shared/categorias";
import type { CategoriaId } from "@prumod/shared/categorias";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ParsedAnuncio } from "./anuncio";
import type { EntidadeAdjudicante } from "./entidadeAdjudicante";
import { Entity } from "./entity";
import { placeLote } from "./lotePlace";
import type { LotePlace } from "./lotePlace";

/** One anúncio of a concurso: its provenance. */
export type Anuncio = {
  readonly id: string;
  readonly fonte: "dr";
  readonly identificacao: string;
  readonly numero: string;
  readonly publicationDate: string;
  readonly link: string;
  readonly collectedAt: Date;
  /** The chain head: the anúncio no other anúncio alters. */
  readonly isCurrent: boolean;
};

export type Lote = {
  /** Never changes once the lote exists (ADR 0003). */
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  readonly place: LotePlace;
  readonly valorCents: number | null;
  readonly prazoExecucaoDias: number | null;
  readonly cpv: string | null;
  /** The annex I categoria of the CPV; null is «Por classificar». */
  readonly categoriaCpv: CategoriaId | null;
};

export type ConcursoProps = {
  readonly entidade: EntidadeAdjudicante;
  readonly titulo: string;
  readonly plataforma: string | null;
  readonly texto: string;
  readonly publicationDate: string;
  readonly deadline: Date | null;
  readonly alterado: boolean;
  readonly intencaoCancelamento: boolean;
  readonly lotesAlterados: boolean;
  readonly anuncios: readonly Anuncio[];
  readonly lotes: readonly Lote[];
};

/**
 * Why this slice stores an empreitada anúncio as «por ler» instead of merging it: a deliberate
 * deferral, not a failure. Any other «por ler» reason is one the recolha did not expect.
 */
export const notMergedYetReasons = [
  "alteracao",
  "semLotes",
  "variosLocais",
  "localizacaoDesconhecida",
] as const;

export type NotMergedYet = (typeof notMergedYetReasons)[number];

/** What a new concurso needs besides its first anúncio. */
export type FirstAnuncioContext = {
  readonly entidade: EntidadeAdjudicante;
  readonly places: PlaceCatalogue;
  readonly collectedAt: Date;
  readonly newId: () => string;
};

function categoriaOf(cpv: string | null): CategoriaId | null {
  if (cpv === null) return null;

  const categoria = categoriaOfCpv(cpv);

  return categoria === POR_CLASSIFICAR ? null : categoria;
}

/**
 * A concurso, the anúncios that published it and its lotes. Only the collector changes it, and
 * only through its own methods; its repository has no delete.
 */
export class Concurso extends Entity {
  private constructor(
    id: string,
    readonly props: ConcursoProps,
  ) {
    super(id);
  }

  static restore(id: string, props: ConcursoProps) {
    return new Concurso(id, props);
  }

  /**
   * The case this slice cannot merge yet, if any: an alteração, an anúncio without lotes (a
   * concurso has one or more), or a lote placed in several places or in an unknown one. Those
   * anúncios wait as «por ler» for the complete recolha.
   */
  static notMergedYet(anuncio: ParsedAnuncio, places: PlaceCatalogue): NotMergedYet | null {
    if (anuncio.alters !== null) return "alteracao";

    if (anuncio.lotes.length === 0) return "semLotes";

    for (const lote of anuncio.lotes) {
      const kind = placeLote(lote.locais, places).kind;

      if (kind === "variosLocais" || kind === "localizacaoDesconhecida") return kind;
    }

    return null;
  }

  /** The concurso that a first, original anúncio publishes. */
  static fromFirstAnuncio(anuncio: ParsedAnuncio, context: FirstAnuncioContext) {
    const reason = Concurso.notMergedYet(anuncio, context.places);

    if (reason !== null) throw new Error("This anúncio cannot open a concurso yet: " + reason);

    return new Concurso(context.newId(), {
      entidade: context.entidade,
      titulo: anuncio.titulo,
      plataforma: anuncio.plataforma,
      texto: anuncio.texto,
      publicationDate: anuncio.publicationDate,
      deadline: anuncio.deadline,
      alterado: false,
      intencaoCancelamento: false,
      lotesAlterados: false,
      anuncios: [
        {
          id: context.newId(),
          fonte: "dr",
          identificacao: anuncio.identificacao,
          numero: anuncio.numero,
          publicationDate: anuncio.publicationDate,
          link: anuncio.link,
          collectedAt: context.collectedAt,
          isCurrent: true,
        },
      ],
      lotes: anuncio.lotes.map((lote) => ({
        id: context.newId(),
        numero: lote.numero,
        obra: lote.obra,
        place: placeLote(lote.locais, context.places),
        valorCents: lote.valorCents,
        prazoExecucaoDias: lote.prazoExecucaoDias,
        cpv: lote.cpv,
        categoriaCpv: categoriaOf(lote.cpv),
      })),
    });
  }

  hasAnuncio(fonte: "dr", identificacao: string) {
    return this.props.anuncios.some(
      (anuncio) => anuncio.fonte === fonte && anuncio.identificacao === identificacao,
    );
  }

  /**
   * Applies an anúncio the concurso already holds: nothing changes, so a rerun duplicates
   * nothing. Merging a new anúncio into an existing concurso arrives with the complete recolha.
   */
  applyAnuncio(anuncio: ParsedAnuncio): Concurso {
    if (this.hasAnuncio("dr", anuncio.identificacao)) return this;

    throw new Error("Merging another anúncio into a concurso is not supported yet.");
  }
}
