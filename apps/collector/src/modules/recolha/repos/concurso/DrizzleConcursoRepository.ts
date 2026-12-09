import type { Database } from "@prumod/db";
import {
  anuncioTable,
  concursoTable,
  entidadeAdjudicanteTable,
  entidadeDesignacaoTable,
  loteTable,
} from "@prumod/db/schema/concursos";
import type { CategoriaId } from "@prumod/shared/categorias";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Anuncio, Concurso, Lote } from "../../domain/Concurso.entity";
import { Concurso as ConcursoEntity } from "../../domain/Concurso.entity";
import type { ConcursoRepository } from "./concurso.repository";
import type { EntidadeAdjudicante, EntidadeKey } from "../../domain/entidadeAdjudicante";
import { lotePlaceKinds } from "../../domain/lotePlace";
import type { WriteBatch } from "../../domain/writeBatch.unitOfWork";
import { neonBatch } from "../../infra/outgoing/writeBatch/NeonWriteBatches";

const localAnuncioSchema = z.array(
  z.object({ distrito: z.string(), concelho: z.string(), freguesia: z.string() }),
);

const placeKindSchema = z.enum(lotePlaceKinds);
const categoriaSchema = z.enum(["1", "2", "3", "4", "5"]).nullable();

function toEntidade(row: typeof entidadeAdjudicanteTable.$inferSelect): EntidadeAdjudicante {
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
  if (row.fonte !== "dr" || row.numero === null || row.link === null || row.collectedAt === null)
    throw new Error("This slice reads only collected Diário da República anúncios: " + row.id);

  return {
    id: row.id,
    fonte: row.fonte,
    identificacao: row.identificacao,
    numero: row.numero,
    publicationDate: row.publicationDate,
    link: row.link,
    collectedAt: row.collectedAt,
    isCurrent: row.isCurrent,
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
      .select({ concurso: concursoTable, entidade: entidadeAdjudicanteTable })
      .from(anuncioTable)
      .innerJoin(concursoTable, eq(concursoTable.id, anuncioTable.concursoId))
      .innerJoin(
        entidadeAdjudicanteTable,
        eq(entidadeAdjudicanteTable.id, concursoTable.entidadeId),
      )
      .where(and(eq(anuncioTable.fonte, fonte), eq(anuncioTable.identificacao, identificacao)))
      .limit(1);

    if (found === undefined) return undefined;

    const { concurso, entidade } = found;

    const anuncios = await this.db
      .select()
      .from(anuncioTable)
      .where(eq(anuncioTable.concursoId, concurso.id))
      .orderBy(asc(anuncioTable.publicationDate), asc(anuncioTable.identificacao));

    const lotes = await this.db
      .select()
      .from(loteTable)
      .where(eq(loteTable.concursoId, concurso.id))
      .orderBy(asc(loteTable.numero));

    return ConcursoEntity.restore(concurso.id, {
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
    });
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
      this.db.insert(anuncioTable).values(
        props.anuncios.map((anuncio) => ({
          ...anuncio,
          concursoId: concurso.id,
          altersAnuncioId: null,
          motivo: null,
          descricaoAlteracoes: null,
        })),
      ),
    );

    if (props.lotes.length > 0)
      queue.add(
        this.db.insert(loteTable).values(
          props.lotes.map((lote) => ({
            id: lote.id,
            concursoId: concurso.id,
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
          })),
        ),
      );
  }
}
