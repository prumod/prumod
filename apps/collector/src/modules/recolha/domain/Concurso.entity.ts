import type { CategoriaId } from "@prumod/shared/categorias";
import { err, Exception, ok, WatchedList } from "@prumod/shared/model";
import type { ItemKind } from "@prumod/shared/model";
import type { Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { CpvTable } from "./cpvTable";
import type { AlteredAnuncio, ParsedAnuncio, ParsedLote } from "./anuncio";
import type { EntidadeAdjudicanteReadModel } from "./entidadeAdjudicante.readModel";
import { Entity } from "./entity";
import { placeLote } from "./lotePlace";
import type { LotePlace } from "./lotePlace";

/**
 * One anúncio of a concurso: its provenance. An anúncio known only from an alteração's header has
 * no link and no collection date.
 */
export type Anuncio = {
  readonly id: string;
  readonly fonte: "dr";
  readonly identificacao: string;
  readonly numero: string;
  readonly publicationDate: string;
  readonly link: string | null;
  readonly collectedAt: Date | null;
  /** The anúncio this one alters, when it is an alteração. */
  readonly altersAnuncioId: string | null;
  readonly motivo: string | null;
  readonly descricaoAlteracoes: string | null;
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
  readonly entidade: EntidadeAdjudicanteReadModel;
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

/** An anúncio that alters itself, or an anúncio that already alters it: the chain would be a loop. */
export class AlteracaoCycle extends Exception("AlteracaoCycle")<{ message: string }> {
  constructor() {
    super({
      message: "Um anúncio não pode alterar-se a si próprio nem a um anúncio que o altera.",
    });
  }
}

type Watched = {
  readonly anuncios: WatchedList<Anuncio>;
  readonly lotes: WatchedList<Lote>;
};

const anuncioKind: ItemKind<Anuncio> = {
  idOf: (anuncio) => anuncio.id,
  same: (one, other) =>
    one.identificacao === other.identificacao &&
    one.numero === other.numero &&
    one.publicationDate === other.publicationDate &&
    one.link === other.link &&
    one.collectedAt?.getTime() === other.collectedAt?.getTime() &&
    one.altersAnuncioId === other.altersAnuncioId &&
    one.motivo === other.motivo &&
    one.descricaoAlteracoes === other.descricaoAlteracoes &&
    one.isCurrent === other.isCurrent,
};

const loteKind: ItemKind<Lote> = {
  idOf: (lote) => lote.id,
  same: (one, other) =>
    one.numero === other.numero &&
    one.obra === other.obra &&
    one.valorCents === other.valorCents &&
    one.prazoExecucaoDias === other.prazoExecucaoDias &&
    one.cpv === other.cpv &&
    one.categoriaCpv === other.categoriaCpv &&
    one.place.kind === other.place.kind &&
    one.place.placeId === other.place.placeId &&
    one.place.distritoCode === other.place.distritoCode &&
    one.place.concelhoCode === other.place.concelhoCode &&
    one.place.freguesiaCode === other.place.freguesiaCode &&
    one.place.point?.latitude === other.place.point?.latitude &&
    one.place.point?.longitude === other.place.point?.longitude &&
    one.place.pointApproximate === other.place.pointApproximate &&
    JSON.stringify(one.place.localAnuncio) === JSON.stringify(other.place.localAnuncio),
};

/** What applying an anúncio needs besides the anúncio. */
export type AnuncioContext = {
  readonly places: PlaceCatalogue;
  readonly cpvTable: CpvTable;
  readonly collectedAt: Date;
  readonly newId: () => string;
};

/** What a new concurso needs besides its first anúncio. */
export type FirstAnuncioContext = AnuncioContext & {
  readonly entidade: EntidadeAdjudicanteReadModel;
};

function withoutAccents(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

/** The alteração's motivo that puts the concurso in the estado «Intenção de cancelamento». */
function cancelsTheConcurso(motivo: string | null) {
  return (
    motivo !== null && withoutAccents(motivo).trim().toLowerCase() === "intencao de cancelamento"
  );
}

function loteOf(parsed: ParsedLote, id: string, context: AnuncioContext): Lote {
  return {
    id,
    numero: parsed.numero,
    obra: parsed.obra,
    place: placeLote(parsed.locais, context.places),
    valorCents: parsed.valorCents,
    prazoExecucaoDias: parsed.prazoExecucaoDias,
    cpv: parsed.cpv,
    categoriaCpv: context.cpvTable.categoriaOf(parsed.cpv),
  };
}

function entryOf(anuncio: ParsedAnuncio, id: string, collectedAt: Date): Anuncio {
  return {
    id,
    fonte: "dr",
    identificacao: anuncio.identificacao,
    numero: anuncio.numero,
    publicationDate: anuncio.publicationDate,
    link: anuncio.link,
    collectedAt,
    altersAnuncioId: null,
    motivo: null,
    descricaoAlteracoes: null,
    isCurrent: false,
  };
}

/** The altered anúncio of an alteração's header: known by its number and date only. */
function headerEntry(altered: AlteredAnuncio, id: string): Anuncio {
  return {
    id,
    fonte: "dr",
    identificacao: altered.identificacao,
    numero: altered.numero,
    publicationDate: altered.publicationDate,
    link: null,
    collectedAt: null,
    altersAnuncioId: null,
    motivo: null,
    descricaoAlteracoes: null,
    isCurrent: false,
  };
}

function oldestFirst(one: Anuncio, other: Anuncio) {
  if (one.publicationDate !== other.publicationDate)
    return one.publicationDate < other.publicationDate ? -1 : 1;

  // The IdIncm is a number written as text: 99999 comes before 100000.
  return one.identificacao.localeCompare(other.identificacao, "en", { numeric: true });
}

/**
 * The chain head: the anúncio no other anúncio alters. Two alterações of one anúncio leave two
 * heads; the latest published one wins.
 */
function chainHead(anuncios: readonly Anuncio[]): Anuncio {
  const altered = new Set(anuncios.map((anuncio) => anuncio.altersAnuncioId));
  const heads = anuncios.filter((anuncio) => !altered.has(anuncio.id)).sort(oldestFirst);
  const head = heads.at(-1);

  if (head === undefined) throw new Error("A concurso's anúncios always have a chain head.");

  return head;
}

/** The anúncios with their chain head marked, oldest first. */
function withHead(anuncios: readonly Anuncio[]) {
  const head = chainHead(anuncios);

  return {
    head,
    anuncios: anuncios
      .map((anuncio) => ({ ...anuncio, isCurrent: anuncio.id === head.id }))
      .sort(oldestFirst),
  };
}

function earliest(dates: readonly string[]) {
  return [...dates].sort()[0]!;
}

/**
 * A concurso, the anúncios that published it and its lotes. Only the collector changes it, and
 * only through its own methods; its repository has no delete.
 */
export class Concurso extends Entity {
  private constructor(
    id: string,
    readonly props: ConcursoProps,
    /** The anúncios and the lotes as stored, and what changed in them since. */
    private readonly watched: Watched,
    /**
     * Names the stored state this concurso was read from, or null when it was never read. Only the
     * repository gives it a meaning: it saves a concurso only over the state it was read from.
     */
    readonly version: string | null,
  ) {
    super(id);
  }

  /** A concurso as stored: nothing in it has changed yet. */
  static restore(id: string, props: ConcursoProps, version: string) {
    return new Concurso(
      id,
      props,
      {
        anuncios: WatchedList.restore(props.anuncios, anuncioKind),
        lotes: WatchedList.restore(props.lotes, loteKind),
      },
      version,
    );
  }

  /** The same concurso with other data, keeping what it knows about what was stored. */
  private changedTo(props: ConcursoProps) {
    return new Concurso(
      this.id,
      props,
      {
        anuncios: this.watched.anuncios.with(props.anuncios),
        lotes: this.watched.lotes.with(props.lotes),
      },
      this.version,
    );
  }

  /** What changed in the anúncios and the lotes since the concurso was restored or committed. */
  changes() {
    return {
      newAnuncios: this.watched.anuncios.getNewItems(),
      updatedAnuncios: this.watched.anuncios.getUpdatedItems(),
      newLotes: this.watched.lotes.getNewItems(),
      updatedLotes: this.watched.lotes.getUpdatedItems(),
    };
  }

  /** The same concurso as the stored one, under the version of the save that stored it. */
  committed(version: string) {
    return new Concurso(
      this.id,
      this.props,
      { anuncios: this.watched.anuncios.committed(), lotes: this.watched.lotes.committed() },
      version,
    );
  }

  /**
   * The concurso that an anúncio opens. An alteração whose altered anúncio the recolha does not
   * hold opens it too, with the altered anúncio as an entry of number and date only. Everything
   * in it is new.
   */
  static fromFirstAnuncio(
    anuncio: ParsedAnuncio,
    context: FirstAnuncioContext,
  ): Result<Concurso, AlteracaoCycle> {
    if (anuncio.alters?.identificacao === anuncio.identificacao) return err(new AlteracaoCycle());

    const first = { ...entryOf(anuncio, context.newId(), context.collectedAt), isCurrent: true };

    const altered =
      anuncio.alters === null ? undefined : headerEntry(anuncio.alters, context.newId());

    const { anuncios } = withHead([
      ...(altered === undefined ? [] : [altered]),
      altered === undefined
        ? first
        : {
            ...first,
            altersAnuncioId: altered.id,
            motivo: anuncio.motivo,
            descricaoAlteracoes: anuncio.descricaoAlteracoes,
          },
    ]);

    const lotes = anuncio.lotes.map((lote) => loteOf(lote, context.newId(), context));

    return ok(
      new Concurso(
        context.newId(),
        {
          entidade: context.entidade,
          titulo: anuncio.titulo,
          plataforma: anuncio.plataforma,
          texto: anuncio.texto,
          publicationDate: earliest(anuncios.map((each) => each.publicationDate)),
          deadline: anuncio.deadline,
          alterado: anuncios.length > 1,
          intencaoCancelamento: altered !== undefined && cancelsTheConcurso(anuncio.motivo),
          lotesAlterados: false,
          anuncios,
          lotes,
        },
        {
          anuncios: WatchedList.restore<Anuncio>([], anuncioKind).with(anuncios),
          lotes: WatchedList.restore<Lote>([], loteKind).with(lotes),
        },
        null,
      ),
    );
  }

  hasAnuncio(fonte: "dr", identificacao: string) {
    return this.props.anuncios.some(
      (anuncio) => anuncio.fonte === fonte && anuncio.identificacao === identificacao,
    );
  }

  /** The anúncios whose own text the concurso still lacks: known only from an alteração's header. */
  private entryOf(identificacao: string) {
    return this.props.anuncios.find((anuncio) => anuncio.identificacao === identificacao);
  }

  /**
   * Joins an anúncio to the concurso. An anúncio the concurso already holds changes nothing,
   * except one it knew only from a header, which gains its link. The data come from the chain
   * head, so an anúncio that is not the head, such as a late original, adds its provenance and
   * replaces nothing. A matched lote keeps its id and takes the head's data; a lote number the
   * head lacks keeps its lote; a new number adds one. Either change sets «lotes alterados».
   */
  applyAnuncio(anuncio: ParsedAnuncio, context: AnuncioContext): Result<Concurso, AlteracaoCycle> {
    const known = this.entryOf(anuncio.identificacao);

    if (known !== undefined && known.link !== null) return ok(this);

    const entry = {
      ...entryOf(anuncio, known?.id ?? context.newId(), context.collectedAt),
      altersAnuncioId: known?.altersAnuncioId ?? null,
    };

    const others = this.props.anuncios.filter((each) => each.id !== entry.id);

    const altered =
      anuncio.alters === null
        ? undefined
        : (this.entryOf(anuncio.alters.identificacao) ??
          headerEntry(anuncio.alters, context.newId()));

    if (
      altered !== undefined &&
      (altered.identificacao === anuncio.identificacao || this.alters(altered, entry.id))
    )
      return err(new AlteracaoCycle());

    const joined: Anuncio = {
      ...entry,
      altersAnuncioId: altered?.id ?? entry.altersAnuncioId,
      motivo: altered === undefined ? null : anuncio.motivo,
      descricaoAlteracoes: altered === undefined ? null : anuncio.descricaoAlteracoes,
    };

    const { anuncios, head } = withHead([
      ...others,
      ...(altered === undefined || others.includes(altered) ? [] : [altered]),
      joined,
    ]);

    const common = {
      ...this.props,
      anuncios,
      alterado: anuncios.length > 1,
      intencaoCancelamento:
        this.props.intencaoCancelamento ||
        (altered !== undefined && cancelsTheConcurso(anuncio.motivo)),
      publicationDate: earliest([
        this.props.publicationDate,
        ...anuncios.map((each) => each.publicationDate),
      ]),
    };

    if (head.id !== joined.id) return ok(this.changedTo(common));

    const { lotes, changed } = this.mergedLotes(anuncio.lotes, context);

    return ok(
      this.changedTo({
        ...common,
        titulo: anuncio.titulo,
        plataforma: anuncio.plataforma,
        texto: anuncio.texto,
        deadline: anuncio.deadline,
        lotesAlterados: this.props.lotesAlterados || changed,
        lotes,
      }),
    );
  }

  /** Whether `from` alters the anúncio with this id, directly or through the anúncios it alters. */
  private alters(from: Anuncio, id: string) {
    const seen = new Set<string>();

    for (
      let node: Anuncio | undefined = from;
      node !== undefined && !seen.has(node.id);
      node = this.props.anuncios.find((each) => each.id === node?.altersAnuncioId)
    ) {
      if (node.id === id) return true;

      seen.add(node.id);
    }

    return false;
  }

  private mergedLotes(parsed: readonly ParsedLote[], context: AnuncioContext) {
    const held = new Map(this.props.lotes.map((lote) => [lote.numero, lote]));
    const numbers = new Set(parsed.map((lote) => lote.numero));

    const matched = parsed.map((lote) =>
      loteOf(lote, held.get(lote.numero)?.id ?? context.newId(), context),
    );

    const kept = this.props.lotes.filter((lote) => !numbers.has(lote.numero));

    return {
      lotes: [...matched, ...kept].sort((one, other) => one.numero - other.numero),
      changed: kept.length > 0 || parsed.some((lote) => !held.has(lote.numero)),
    };
  }

  /** The same concurso with each lote's categoria of the CPV read again from the CPV table. */
  withCategoriasOfCpv(table: CpvTable): Concurso {
    return this.changedTo({
      ...this.props,
      lotes: this.props.lotes.map((lote) => ({
        ...lote,
        categoriaCpv: table.categoriaOf(lote.cpv),
      })),
    });
  }
}
