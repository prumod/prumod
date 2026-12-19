import { QueryBuilder } from "drizzle-orm/pg-core";
import { and, asc, between, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "@prumod/db";
import {
  anuncioTable,
  concursoTable,
  entidadeAdjudicanteTable,
  loteTable,
} from "@prumod/db/schema/concursos";
import type { CategoriaId } from "@prumod/shared/categorias";
import { lotePlaceKinds } from "../../domain/candidateLote.readModel.js";
import type {
  CandidateLoteReadModel,
  ComparisonLoteReadModel,
  LotePlaceKind,
  PublicLoteReadModel,
} from "../../domain/candidateLote.readModel.js";
import { accentedLetters, plainLetters } from "../../domain/concursoName.js";
import type { AnuncioRecord } from "../../domain/concurso.js";
import type {
  ConcursoReadModel,
  ConcursoWithLotesReadModel,
} from "../../domain/concurso.readModel.js";
import type { ConcursoSummaryReadModel } from "../../domain/concursoSummary.readModel.js";
import type { EntidadeReadModel } from "../../domain/entidade.readModel.js";
import { loteCategoriaManualTable } from "../../infra/outgoing/drizzle/loteCategoriaManualTable.server.js";
import { EARTH_RADIUS_KM } from "../../domain/Distance.value.js";
import type { LoteRepository, Narrowing } from "./lote.repository.js";
import type { NearestConcursos } from "../../domain/titleSearch.js";
import type { TitleMatchesReadModel } from "../../domain/titleMatches.readModel.js";

function placeKindOf(value: string): LotePlaceKind {
  const kind = lotePlaceKinds.find((each) => each === value);

  if (kind === undefined) throw new Error("Unknown lote place kind: " + value);

  return kind;
}

// The lote and concurso columns both listings read, with the concurso's publication date as text
// in a fixed format, so the Worker and Node both give «2026-12-02»: the driver returns a date
// column as a string in Node and not in the Worker.
const publicColumns = {
  id: loteTable.id,
  numero: loteTable.numero,
  obra: loteTable.obra,
  placeKind: loteTable.placeKind,
  placeId: loteTable.placeId,
  distritoCode: loteTable.distritoCode,
  latitude: loteTable.latitude,
  longitude: loteTable.longitude,
  pointApproximate: loteTable.pointApproximate,
  valorCents: loteTable.valorCents,
  prazoExecucaoDias: loteTable.prazoExecucaoDias,
  categoriaCpv: loteTable.categoriaCpv,
  concursoId: concursoTable.id,
  titulo: concursoTable.titulo,
  entidadeId: concursoTable.entidadeId,
  entidadeDesignacao: entidadeAdjudicanteTable.designacao,
  publicationDate: sql<string>`to_char(${concursoTable.publicationDate}, 'YYYY-MM-DD')`,
  deadline: concursoTable.deadline,
  alterado: concursoTable.alterado,
  intencaoCancelamento: concursoTable.intencaoCancelamento,
  lotesAlterados: concursoTable.lotesAlterados,
};

// The same columns with the viewing company's manual categoria, null when it chose none.
const candidateColumns = { ...publicColumns, categoriaManual: loteCategoriaManualTable.categoria };

type PublicRecord = {
  id: string;
  numero: number;
  obra: string;
  placeKind: string;
  placeId: string | null;
  distritoCode: string | null;
  latitude: number | null;
  longitude: number | null;
  pointApproximate: boolean;
  valorCents: number | null;
  prazoExecucaoDias: number | null;
  categoriaCpv: string | null;
  concursoId: string;
  titulo: string;
  entidadeId: string;
  entidadeDesignacao: string;
  publicationDate: string;
  deadline: Date | null;
  alterado: boolean;
  intencaoCancelamento: boolean;
  lotesAlterados: boolean;
};

type CandidateRecord = PublicRecord & { categoriaManual: string | null };

function publicLoteOf(row: PublicRecord): PublicLoteReadModel {
  return {
    id: row.id,
    numero: row.numero,
    obra: row.obra,
    placeKind: placeKindOf(row.placeKind),
    placeId: row.placeId,
    distritoCode: row.distritoCode,
    latitude: row.latitude,
    longitude: row.longitude,
    pointApproximate: row.pointApproximate,
    valorCents: row.valorCents,
    prazoExecucaoDias: row.prazoExecucaoDias,
    // SAFETY: the lote_categoria_cpv_check constraint allows only the five categoria ids or null.
    categoriaCpv: row.categoriaCpv as CategoriaId | null,
    concurso: {
      id: row.concursoId,
      titulo: row.titulo,
      entidadeId: row.entidadeId,
      entidadeDesignacao: row.entidadeDesignacao,
      publicationDate: row.publicationDate,
      deadline: row.deadline,
      alterado: row.alterado,
      intencaoCancelamento: row.intencaoCancelamento,
      lotesAlterados: row.lotesAlterados,
    },
  };
}

function candidateOf(row: CandidateRecord): CandidateLoteReadModel {
  return {
    ...publicLoteOf(row),
    // SAFETY: the lote_categoria_manual_categoria_check constraint allows only the five categoria ids.
    categoriaManual: row.categoriaManual as CategoriaId | null,
  };
}

/** A word as a LIKE pattern's literal text: «%», «_» and the escape character lose their meaning. */
function escapeLike(word: string) {
  return word.replaceAll(/[\\%_]/g, (character) => `\\${character}`);
}

function narrowingKey(companyId: string, { box, publicationDate, deadlineNotBefore }: Narrowing) {
  return JSON.stringify({
    companyId,
    box,
    publicationDate,
    deadlineNotBefore: deadlineNotBefore === null ? null : deadlineNotBefore.toISOString(),
  });
}

/** Reads the lotes with one query that narrows by the box around the company, the publication dates and the prazo. */
export class DrizzleLoteRepository implements LoteRepository {
  /**
   * The candidates of the latest narrowing only: a request that searches again with other dates
   * reads again, and never holds one array of up to 10 000 lotes for each narrowing it has tried.
   */
  private cached:
    | { readonly key: string; readonly candidates: readonly CandidateLoteReadModel[] }
    | undefined;

  constructor(private readonly db: Database) {}

  async findCandidates(companyId: string, narrowing: Narrowing) {
    const key = narrowingKey(companyId, narrowing);

    if (this.cached?.key === key) return [...this.cached.candidates];

    const { box, publicationDate, deadlineNotBefore } = narrowing;

    const candidateConcursos = new QueryBuilder()
      .select({ id: loteTable.concursoId })
      .from(loteTable)
      .where(
        or(
          isNull(loteTable.latitude),
          and(
            between(loteTable.latitude, box.minLatitude, box.maxLatitude),
            between(loteTable.longitude, box.minLongitude, box.maxLongitude),
          ),
        ),
      );

    const rows = await this.db
      .select(candidateColumns)
      .from(loteTable)
      .innerJoin(concursoTable, eq(concursoTable.id, loteTable.concursoId))
      .innerJoin(
        entidadeAdjudicanteTable,
        eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
      )
      .leftJoin(
        loteCategoriaManualTable,
        and(
          eq(loteCategoriaManualTable.loteId, loteTable.id),
          eq(loteCategoriaManualTable.companyId, companyId),
        ),
      )
      .where(
        and(
          inArray(loteTable.concursoId, candidateConcursos),
          publicationDate.from === undefined
            ? undefined
            : gte(concursoTable.publicationDate, publicationDate.from),
          publicationDate.to === undefined
            ? undefined
            : lte(concursoTable.publicationDate, publicationDate.to),
          deadlineNotBefore === null
            ? undefined
            : or(
                isNull(concursoTable.deadline),
                gt(concursoTable.deadline, deadlineNotBefore),
                eq(concursoTable.intencaoCancelamento, true),
              ),
        ),
      );

    const candidates = rows.map(candidateOf);

    this.cached = { key, candidates };

    return [...candidates];
  }

  async findLotes(companyId: string, ids: readonly string[]): Promise<ComparisonLoteReadModel[]> {
    if (ids.length === 0) return [];

    const rows = await this.db
      .select({ ...candidateColumns, plataforma: concursoTable.plataforma })
      .from(loteTable)
      .innerJoin(concursoTable, eq(concursoTable.id, loteTable.concursoId))
      .innerJoin(
        entidadeAdjudicanteTable,
        eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
      )
      .leftJoin(
        loteCategoriaManualTable,
        and(
          eq(loteCategoriaManualTable.loteId, loteTable.id),
          eq(loteCategoriaManualTable.companyId, companyId),
        ),
      )
      .where(inArray(loteTable.id, [...ids]));

    return rows.map((row) => ({ ...candidateOf(row), plataforma: row.plataforma }));
  }

  async findByTitleWords(
    words: readonly string[],
    nearest: NearestConcursos,
  ): Promise<TitleMatchesReadModel> {
    if (words.length === 0) return { lotes: [], omittedLotes: 0 };

    // The title is folded as `foldTitle` does: accents removed, then lower case.
    const folded = sql`lower(translate(${concursoTable.titulo}, ${accentedLetters}, ${plainLetters}))`;

    // The parameters are cast, or the server types a whole number such as 38 as an integer.
    const fromLatitude = sql`cast(${nearest.to.latitude} as double precision)`;
    const fromLongitude = sql`cast(${nearest.to.longitude} as double precision)`;
    const earthRadius = sql`cast(${EARTH_RADIUS_KM} as double precision)`;
    const radius = sql`cast(${nearest.radiusKm} as double precision)`;

    const hasPoint = sql`(${loteTable.latitude} is not null and ${loteTable.longitude} is not null)`;

    // The haversine distance of `Distance.between`; a lote without a point has none (null), where
    // `least(1, null)` would give it the distance to the far side of the Earth.
    const distanceKm = sql<
      number | null
    >`case when ${hasPoint} then 2 * ${earthRadius} * asin(sqrt(least(1,
      power(sin(radians(${loteTable.latitude} - ${fromLatitude}) / 2), 2)
      + cos(radians(${fromLatitude})) * cos(radians(${loteTable.latitude}))
        * power(sin(radians(${loteTable.longitude} - ${fromLongitude}) / 2), 2)))) end`;

    const distrito = sql`coalesce(${loteTable.distritoCode}, split_part(${loteTable.placeId}, ':', 1))`;

    const distritoIsInside =
      nearest.insideDistritos.length === 0
        ? sql`false`
        : inArray(distrito, [...nearest.insideDistritos]);

    // 0 when the radius admits the lote and 1 when it does not, as `RadiusFilter` decides.
    const outsideTheRadius = sql<number>`case
      when ${loteTable.placeKind} in ('todoPais', 'variosLocais', 'localizacaoDesconhecida') then 0
      when ${loteTable.placeKind} = 'todoDistrito' then (case when ${distritoIsInside} then 0 else 1 end)
      when not ${hasPoint} then 0
      when floor(${distanceKm} + 0.5) <= ${radius} then 0
      else 1 end`;

    // A concurso inside the radius first, then the nearest, one with no point last, so the query
    // reads `limit` of them and a nearer one outside never displaces one inside.
    const nearestConcursos = this.db
      .select({ id: concursoTable.id })
      .from(concursoTable)
      .innerJoin(loteTable, eq(loteTable.concursoId, concursoTable.id))
      .where(and(...words.map((word) => sql`${folded} like ${`%${escapeLike(word)}%`}`)))
      .groupBy(concursoTable.id)
      .orderBy(
        sql`min(${outsideTheRadius}) asc`,
        sql`min(${distanceKm}) asc nulls last`,
        asc(concursoTable.id),
      )
      .limit(nearest.limit);

    // Of each concurso the nearest `lotesPerConcurso` lotes with a point, and one lote for each
    // place without one; `total` is how many lotes the concurso has.
    const ranked = this.db
      .select({
        id: loteTable.id,
        keep: sql<boolean>`row_number() over (
          partition by ${loteTable.concursoId}, ${hasPoint},
            case when ${hasPoint} then '' else ${loteTable.placeKind} || '|' || ${distrito} end
          order by ${distanceKm} asc nulls last, ${loteTable.id}
        ) <= case when ${hasPoint} then ${nearest.lotesPerConcurso} else 1 end`.as("keep"),
        total: sql<string>`count(*) over (partition by ${loteTable.concursoId})`.as("total"),
      })
      .from(loteTable)
      .where(inArray(loteTable.concursoId, nearestConcursos))
      .as("ranked");

    const rows = await this.db
      .select({ ...publicColumns, total: ranked.total })
      .from(ranked)
      .innerJoin(loteTable, eq(loteTable.id, ranked.id))
      .innerJoin(concursoTable, eq(concursoTable.id, loteTable.concursoId))
      .innerJoin(
        entidadeAdjudicanteTable,
        eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
      )
      .where(eq(ranked.keep, true));

    const totals = new Map(rows.map((row) => [row.concursoId, Number(row.total)]));

    return {
      lotes: rows.map(publicLoteOf),
      omittedLotes: [...totals.values()].reduce((sum, total) => sum + total, 0) - rows.length,
    };
  }

  async findEntidades(ids: readonly string[]): Promise<EntidadeReadModel[]> {
    if (ids.length === 0) return [];

    return this.db
      .select({
        id: entidadeAdjudicanteTable.id,
        designacao: entidadeAdjudicanteTable.designacao,
      })
      .from(entidadeAdjudicanteTable)
      .where(inArray(entidadeAdjudicanteTable.id, [...ids]));
  }

  /** One `db.batch`, so a concurso costs one subrequest, as a tool call of the assistant is budgeted. */
  async findConcurso(
    companyId: string,
    concursoId: string,
  ): Promise<ConcursoWithLotesReadModel | null> {
    const [headers, anuncios, lotes] = await this.db.batch([
      this.db
        .select({
          id: concursoTable.id,
          titulo: concursoTable.titulo,
          entidade: entidadeAdjudicanteTable.designacao,
          plataforma: concursoTable.plataforma,
          texto: concursoTable.texto,
          publicationDate: sql<string>`to_char(${concursoTable.publicationDate}, 'YYYY-MM-DD')`,
          deadline: concursoTable.deadline,
          alterado: concursoTable.alterado,
          intencaoCancelamento: concursoTable.intencaoCancelamento,
          lotesAlterados: concursoTable.lotesAlterados,
        })
        .from(concursoTable)
        .innerJoin(
          entidadeAdjudicanteTable,
          eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
        )
        .where(eq(concursoTable.id, concursoId)),
      this.db
        .select({
          id: anuncioTable.id,
          isCurrent: anuncioTable.isCurrent,
          numero: anuncioTable.numero,
          publicationDate: sql<string>`to_char(${anuncioTable.publicationDate}, 'YYYY-MM-DD')`,
          link: anuncioTable.link,
          altersAnuncioId: anuncioTable.altersAnuncioId,
          motivo: anuncioTable.motivo,
          descricaoAlteracoes: anuncioTable.descricaoAlteracoes,
        })
        .from(anuncioTable)
        .where(eq(anuncioTable.concursoId, concursoId))
        .orderBy(
          asc(anuncioTable.publicationDate),
          // The IdIncm is a number written as text: 99999 comes before 100000.
          asc(sql`length(${anuncioTable.identificacao})`),
          asc(anuncioTable.identificacao),
        ),
      this.db
        .select(candidateColumns)
        .from(loteTable)
        .innerJoin(concursoTable, eq(concursoTable.id, loteTable.concursoId))
        .innerJoin(
          entidadeAdjudicanteTable,
          eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
        )
        .leftJoin(
          loteCategoriaManualTable,
          and(
            eq(loteCategoriaManualTable.loteId, loteTable.id),
            eq(loteCategoriaManualTable.companyId, companyId),
          ),
        )
        .where(eq(loteTable.concursoId, concursoId)),
    ]);

    const [header] = headers;

    if (header === undefined) return null;

    const concurso: ConcursoReadModel = {
      ...header,
      anuncios: anuncios.map((row): AnuncioRecord => ({
        id: row.id,
        isCurrent: row.isCurrent,
        numero: row.numero,
        publicationDate: row.publicationDate,
        link: row.link,
        altera: row.altersAnuncioId !== null,
        motivo: row.motivo,
        descricaoAlteracoes: row.descricaoAlteracoes,
      })),
    };

    return { concurso, lotes: lotes.map(candidateOf) };
  }

  /** One `db.batch` for all of them, so any number of concursos costs one subrequest, and no texto is read. */
  async findConcursoSummaries(ids: readonly string[]): Promise<ConcursoSummaryReadModel[]> {
    if (ids.length === 0) return [];

    const [headers, anuncios, lotes] = await this.db.batch([
      this.db
        .select({ id: concursoTable.id, titulo: concursoTable.titulo })
        .from(concursoTable)
        .where(inArray(concursoTable.id, [...ids])),
      this.db
        .select({
          id: anuncioTable.id,
          concursoId: anuncioTable.concursoId,
          numero: anuncioTable.numero,
        })
        .from(anuncioTable)
        .where(inArray(anuncioTable.concursoId, [...ids])),
      this.db
        .select({
          id: loteTable.id,
          concursoId: loteTable.concursoId,
          numero: loteTable.numero,
          placeKind: loteTable.placeKind,
          placeId: loteTable.placeId,
          distritoCode: loteTable.distritoCode,
          latitude: loteTable.latitude,
          longitude: loteTable.longitude,
        })
        .from(loteTable)
        .where(inArray(loteTable.concursoId, [...ids])),
    ]);

    return headers.map((header) => ({
      id: header.id,
      titulo: header.titulo,
      anuncios: anuncios
        .filter((row) => row.concursoId === header.id)
        .map((row) => ({ id: row.id, numero: row.numero })),
      lotes: lotes
        .filter((row) => row.concursoId === header.id)
        .map((row) => ({
          id: row.id,
          numero: row.numero,
          placeKind: placeKindOf(row.placeKind),
          placeId: row.placeId,
          distritoCode: row.distritoCode,
          latitude: row.latitude,
          longitude: row.longitude,
        })),
    }));
  }

  async findLote(loteId: string): Promise<PublicLoteReadModel | null> {
    const [row] = await this.db
      .select(publicColumns)
      .from(loteTable)
      .innerJoin(concursoTable, eq(concursoTable.id, loteTable.concursoId))
      .innerJoin(
        entidadeAdjudicanteTable,
        eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
      )
      .where(eq(loteTable.id, loteId));

    return row === undefined ? null : publicLoteOf(row);
  }
}
