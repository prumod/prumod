import type { Database } from "@prumod/db";
import {
  anuncioTable,
  concursoTable,
  entidadeAdjudicanteTable,
  entidadeDesignacaoTable,
  loteTable,
} from "@prumod/db/schema/concursos";
import type { CategoriaId } from "@prumod/shared/categorias";
import { and, asc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Anuncio, Concurso, Lote } from "../../domain/Concurso.entity";
import { Concurso as ConcursoEntity } from "../../domain/Concurso.entity";
import type { CpvTable } from "../../domain/cpvTable";
import type { ConcursoRepository } from "./concurso.repository";
import type { EntidadeAdjudicanteReadModel } from "../../domain/entidadeAdjudicante.readModel";
import type { EntidadeKey } from "../../domain/entidadeAdjudicante";
import { lotePlaceKinds } from "../../domain/lotePlace";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";
import { neonBatch } from "../../infra/outgoing/writeBatch/NeonWriteBatches";

const localAnuncioSchema = z.array(
  z.object({ distrito: z.string(), concelho: z.string(), freguesia: z.string() }),
);

const placeKindSchema = z.enum(lotePlaceKinds);
const categoriaSchema = z.enum(["1", "2", "3", "4", "5"]).nullable();

function toEntidade(
  row: typeof entidadeAdjudicanteTable.$inferSelect,
): EntidadeAdjudicanteReadModel {
  return {
    id: row.id,
    nipc: row.nipc,
    nipcRaw: row.nipcRaw,
    nipcFlag: row.nipcFlag,
    designacao: row.designacao,
    designacaoNormalizada: row.designacaoNormalizada,
  };
}

function toAnuncio(row: typeof anuncioTable.$inferSelect): Anuncio {
  if (row.fonte !== "dr" || row.numero === null)
    throw new Error("This slice reads only Diário da República anúncios: " + row.id);

  return {
    id: row.id,
    fonte: row.fonte,
    identificacao: row.identificacao,
    numero: row.numero,
    publicationDate: row.publicationDate,
    link: row.link,
    collectedAt: row.collectedAt,
    altersAnuncioId: row.altersAnuncioId,
    motivo: row.motivo,
    descricaoAlteracoes: row.descricaoAlteracoes,
    isCurrent: row.isCurrent,
  };
}

function anuncioRow(concursoId: string, anuncio: Anuncio): typeof anuncioTable.$inferInsert {
  return { ...anuncio, concursoId };
}

function loteRow(concursoId: string, lote: Lote): typeof loteTable.$inferInsert {
  return {
    id: lote.id,
    concursoId,
    numero: lote.numero,
    obra: lote.obra,
    placeKind: lote.place.kind,
    placeId: lote.place.placeId,
    distritoCode: lote.place.distritoCode,
    concelhoCode: lote.place.concelhoCode,
    freguesiaCode: lote.place.freguesiaCode,
    localAnuncio: lote.place.localAnuncio,
    latitude: lote.place.point?.latitude ?? null,
    longitude: lote.place.point?.longitude ?? null,
    pointApproximate: lote.place.pointApproximate,
    valorCents: lote.valorCents,
    prazoExecucaoDias: lote.prazoExecucaoDias,
    cpv: lote.cpv,
    categoriaCpv: lote.categoriaCpv,
  };
}

function toLote(row: typeof loteTable.$inferSelect): Lote {
  const categoriaCpv: CategoriaId | null = categoriaSchema.parse(row.categoriaCpv);

  return {
    id: row.id,
    numero: row.numero,
    obra: row.obra,
    place: {
      kind: placeKindSchema.parse(row.placeKind),
      placeId: row.placeId,
      distritoCode: row.distritoCode,
      concelhoCode: row.concelhoCode,
      freguesiaCode: row.freguesiaCode,
      point:
        row.latitude === null || row.longitude === null
          ? null
          : { latitude: row.latitude, longitude: row.longitude },
      pointApproximate: row.pointApproximate,
      localAnuncio: localAnuncioSchema.parse(row.localAnuncio),
    },
    valorCents: row.valorCents,
    prazoExecucaoDias: row.prazoExecucaoDias,
    cpv: row.cpv,
    categoriaCpv,
  };
}

export class DrizzleConcursoRepository implements ConcursoRepository {
  constructor(private readonly db: Database) {}

  async findByAnuncio(fonte: "dr", identificacao: string) {
    const [found] = await this.db
      .select({
        concurso: concursoTable,
        // As text: a Date would lose the microseconds that tell two saves apart.
        version: sql<string>`${concursoTable.updatedAt}::text`,
        entidade: entidadeAdjudicanteTable,
      })
      .from(anuncioTable)
      .innerJoin(concursoTable, eq(concursoTable.id, anuncioTable.concursoId))
      .innerJoin(
        entidadeAdjudicanteTable,
        eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
      )
      .where(and(eq(anuncioTable.fonte, fonte), eq(anuncioTable.identificacao, identificacao)))
      .limit(1);

    if (found === undefined) return undefined;

    const { concurso, version, entidade } = found;

    const anuncios = await this.db
      .select()
      .from(anuncioTable)
      .where(eq(anuncioTable.concursoId, concurso.id))
      .orderBy(
        asc(anuncioTable.publicationDate),
        // The IdIncm is a number written as text: 99999 comes before 100000.
        asc(sql`length(${anuncioTable.identificacao})`),
        asc(anuncioTable.identificacao),
      );

    const lotes = await this.db
      .select()
      .from(loteTable)
      .where(eq(loteTable.concursoId, concurso.id))
      .orderBy(asc(loteTable.numero));

    return ConcursoEntity.restore(
      concurso.id,
      {
        entidade: toEntidade(entidade),
        titulo: concurso.titulo,
        plataforma: concurso.plataforma,
        texto: concurso.texto,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline,
        alterado: concurso.alterado,
        intencaoCancelamento: concurso.intencaoCancelamento,
        lotesAlterados: concurso.lotesAlterados,
        anuncios: anuncios.map(toAnuncio),
        lotes: lotes.map(toLote),
      },
      version,
    );
  }

  async recomputeCategoriasCpv(table: CpvTable, batch: WriteBatch) {
    const queue = neonBatch(batch);
    const stored = await this.db.selectDistinct({ cpv: loteTable.cpv }).from(loteTable);
    const byCategoria = new Map<CategoriaId | null, string[]>();

    // A lote without a CPV has no categoria of the CPV, whatever the table says.
    queue.add(
      this.db
        .update(loteTable)
        .set({ categoriaCpv: null, updatedAt: sql`now()` })
        .where(and(isNull(loteTable.cpv), isNotNull(loteTable.categoriaCpv))),
    );

    for (const { cpv } of stored) {
      if (cpv === null) continue;

      const categoria = table.categoriaOf(cpv);

      byCategoria.set(categoria, [...(byCategoria.get(categoria) ?? []), cpv]);
    }

    for (const [categoria, cpvs] of byCategoria)
      queue.add(
        this.db
          .update(loteTable)
          .set({ categoriaCpv: categoria, updatedAt: sql`now()` })
          .where(
            and(
              inArray(loteTable.cpv, cpvs),
              categoria === null
                ? isNotNull(loteTable.categoriaCpv)
                : or(isNull(loteTable.categoriaCpv), ne(loteTable.categoriaCpv, categoria)),
            ),
          ),
      );
  }

  async findEntidade(key: EntidadeKey) {
    const [row] = await this.db
      .select()
      .from(entidadeAdjudicanteTable)
      .where(
        key.nipc === null
          ? and(
              isNull(entidadeAdjudicanteTable.nipc),
              eq(entidadeAdjudicanteTable.designacaoNormalizada, key.designacaoNormalizada),
            )
          : eq(entidadeAdjudicanteTable.nipc, key.nipc),
      )
      .limit(1);

    return row ? toEntidade(row) : undefined;
  }

  saveNew(concurso: Concurso, batch: WriteBatch) {
    const queue = neonBatch(batch);
    const { entidade, ...props } = concurso.props;

    queue.add(
      this.db
        .insert(entidadeAdjudicanteTable)
        .values(entidade)
        .onConflictDoUpdate({
          target: entidadeAdjudicanteTable.id,
          set: {
            nipcRaw: entidade.nipcRaw,
            nipcFlag: entidade.nipcFlag,
            designacao: entidade.designacao,
            updatedAt: sql`now()`,
          },
        }),
    );
    queue.add(
      this.db
        .insert(entidadeDesignacaoTable)
        .values({
          entidadeId: entidade.id,
          designacao: entidade.designacao,
          firstSeenOn: props.publicationDate,
          lastSeenOn: props.publicationDate,
        })
        .onConflictDoUpdate({
          target: [entidadeDesignacaoTable.entidadeId, entidadeDesignacaoTable.designacao],
          set: {
            firstSeenOn: sql`least(${entidadeDesignacaoTable.firstSeenOn}, excluded.first_seen_on)`,
            lastSeenOn: sql`greatest(${entidadeDesignacaoTable.lastSeenOn}, excluded.last_seen_on)`,
          },
        }),
    );
    queue.add(
      this.db.insert(concursoTable).values({
        id: concurso.id,
        entidadeId: entidade.id,
        titulo: props.titulo,
        plataforma: props.plataforma,
        texto: props.texto,
        publicationDate: props.publicationDate,
        deadline: props.deadline,
        alterado: props.alterado,
        intencaoCancelamento: props.intencaoCancelamento,
        lotesAlterados: props.lotesAlterados,
      }),
    );
    queue.add(
      this.db
        .insert(anuncioTable)
        .values(props.anuncios.map((each) => anuncioRow(concurso.id, each))),
    );

    queue.add(
      this.db.insert(loteTable).values(props.lotes.map((each) => loteRow(concurso.id, each))),
    );
  }

  save(concurso: Concurso, batch: WriteBatch) {
    const queue = neonBatch(batch);
    const { entidade: _entidade, anuncios: _anuncios, lotes: _lotes, ...props } = concurso.props;
    const { newAnuncios, updatedAnuncios, newLotes, updatedLotes } = concurso.changes();

    if (concurso.version === null)
      throw new Error("A concurso that was never read cannot be updated: " + concurso.id);

    // First, so it locks the concurso: a second save waits here, and then sees that the row is no
    // longer the one it read. The NULL it then sets breaks the NOT NULL of `updated_at`, which fails
    // the whole batch; a WHERE would skip this statement and still run the others.
    queue.add(
      this.db
        .update(concursoTable)
        .set({
          titulo: props.titulo,
          plataforma: props.plataforma,
          texto: props.texto,
          publicationDate: props.publicationDate,
          deadline: props.deadline,
          alterado: props.alterado,
          intencaoCancelamento: props.intencaoCancelamento,
          lotesAlterados: props.lotesAlterados,
          updatedAt: sql`case when ${concursoTable.updatedAt} = ${concurso.version}::timestamptz then clock_timestamp() end`,
        })
        .where(eq(concursoTable.id, concurso.id)),
    );

    // Only what changed is written. The chain head moves in the second statement: the partial
    // unique key allows one current anúncio, so the one that stops being current goes first.
    const anuncios = [...newAnuncios, ...updatedAnuncios];

    for (const rows of [
      anuncios.filter((each) => !each.isCurrent),
      anuncios.filter((each) => each.isCurrent),
    ])
      if (rows.length > 0)
        queue.add(
          this.db
            .insert(anuncioTable)
            .values(rows.map((each) => anuncioRow(concurso.id, each)))
            .onConflictDoUpdate({
              target: anuncioTable.id,
              set: {
                numero: sql`excluded.numero`,
                publicationDate: sql`excluded.publication_date`,
                link: sql`excluded.link`,
                collectedAt: sql`excluded.collected_at`,
                altersAnuncioId: sql`excluded.alters_anuncio_id`,
                motivo: sql`excluded.motivo`,
                descricaoAlteracoes: sql`excluded.descricao_alteracoes`,
                isCurrent: sql`excluded.is_current`,
              },
            }),
        );

    const lotes = [...newLotes, ...updatedLotes];

    if (lotes.length > 0)
      queue.add(
        this.db
          .insert(loteTable)
          .values(lotes.map((each) => loteRow(concurso.id, each)))
          .onConflictDoUpdate({
            target: loteTable.id,
            set: {
              obra: sql`excluded.obra`,
              placeKind: sql`excluded.place_kind`,
              placeId: sql`excluded.place_id`,
              distritoCode: sql`excluded.distrito_code`,
              concelhoCode: sql`excluded.concelho_code`,
              freguesiaCode: sql`excluded.freguesia_code`,
              localAnuncio: sql`excluded.local_anuncio`,
              latitude: sql`excluded.latitude`,
              longitude: sql`excluded.longitude`,
              pointApproximate: sql`excluded.point_approximate`,
              valorCents: sql`excluded.valor_cents`,
              prazoExecucaoDias: sql`excluded.prazo_execucao_dias`,
              cpv: sql`excluded.cpv`,
              categoriaCpv: sql`excluded.categoria_cpv`,
              updatedAt: sql`now()`,
            },
          }),
      );
  }
}
