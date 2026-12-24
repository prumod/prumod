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

export type Anuncio = {
  readonly id: string;
  readonly fonte: "dr";
  readonly identificacao: string;
  readonly numero: string;
  readonly publicationDate: string;
  readonly link: string | null;
  readonly collectedAt: Date | null;
  readonly altersAnuncioId: string | null;
  readonly motivo: string | null;
  readonly descricaoAlteracoes: string | null;
  readonly isCurrent: boolean;
};

export type Lote = {
  readonly id: string;
  readonly numero: number;
  readonly obra: string;
  readonly place: LotePlace;
  readonly valorCents: number | null;
  readonly prazoExecucaoDias: number | null;
  readonly cpv: string | null;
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

export type AnuncioContext = {
  readonly places: PlaceCatalogue;
  readonly cpvTable: CpvTable;
  readonly collectedAt: Date;
  readonly newId: () => string;
};

export type FirstAnuncioContext = AnuncioContext & {
  readonly entidade: EntidadeAdjudicanteReadModel;
};

function withoutAccents(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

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

  return one.identificacao.localeCompare(other.identificacao, "en", { numeric: true });
}

function chainHead(anuncios: readonly Anuncio[]): Anuncio {
  const altered = new Set(anuncios.map((anuncio) => anuncio.altersAnuncioId));
  const heads = anuncios.filter((anuncio) => !altered.has(anuncio.id)).sort(oldestFirst);
  const head = heads.at(-1);

  if (head === undefined) throw new Error("A concurso's anúncios always have a chain head.");

  return head;
}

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

export class Concurso extends Entity {
  private constructor(
    id: string,
    readonly props: ConcursoProps,
    private readonly watched: Watched,
  ) {
    super(id);
  }

  static restore(id: string, props: ConcursoProps) {
    return new Concurso(id, props, {
      anuncios: WatchedList.restore(props.anuncios, anuncioKind),
      lotes: WatchedList.restore(props.lotes, loteKind),
    });
  }

  private changedTo(props: ConcursoProps) {
    return new Concurso(this.id, props, {
      anuncios: this.watched.anuncios.with(props.anuncios),
      lotes: this.watched.lotes.with(props.lotes),
    });
  }

  changes() {
    return {
      newAnuncios: this.watched.anuncios.getNewItems(),
      updatedAnuncios: this.watched.anuncios.getUpdatedItems(),
      newLotes: this.watched.lotes.getNewItems(),
      updatedLotes: this.watched.lotes.getUpdatedItems(),
    };
  }

  committed() {
    return new Concurso(this.id, this.props, {
      anuncios: this.watched.anuncios.committed(),
      lotes: this.watched.lotes.committed(),
    });
  }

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
      ),
    );
  }

  hasAnuncio(fonte: "dr", identificacao: string) {
    return this.props.anuncios.some(
      (anuncio) => anuncio.fonte === fonte && anuncio.identificacao === identificacao,
    );
  }

  private entryOf(identificacao: string) {
    return this.props.anuncios.find((anuncio) => anuncio.identificacao === identificacao);
  }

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
