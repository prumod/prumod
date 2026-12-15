import { randomUUID } from "node:crypto";
import {
  anuncioTable,
  concursoTable,
  entidadeAdjudicanteTable,
  loteTable,
} from "@prumod/db/schema/concursos";
import { recolhaTable } from "@prumod/db/schema/recolha";
import type { Database } from "@prumod/db";
import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { DiscoveryRows } from "./discoverySeed.js";

/** The value a conflicting row would have had: the insert refreshes the existing row with it. */
const excluded = (column: AnyPgColumn) => sql`excluded.${sql.identifier(column.name)}`;

/**
 * Writes the entidades, concursos, anúncios, lotes and recolhas of `rows`. A row whose id exists
 * already takes the new values, so writing the same rows again changes nothing and writing them
 * with new deadlines moves the deadlines. The anúncios that are not alterações go first, then the
 * alterações that name them. Nothing else in the tables is touched.
 */
export async function insertDiscoveryRows(db: Database, rows: DiscoveryRows) {
  const { lotes, concursos, recolhas } = rows;

  if (recolhas.length > 0)
    await db
      .insert(recolhaTable)
      .values(
        recolhas.map((recolha) => ({
          publicationDate: recolha.publicationDate,
          lastOutcome: recolha.lastOutcome,
          lastRunAt: new Date(`${recolha.publicationDate}T10:00:00Z`),
          empreitadaAnuncios: recolha.empreitadaAnuncios,
        })),
      )
      .onConflictDoUpdate({
        target: recolhaTable.publicationDate,
        set: {
          lastOutcome: excluded(recolhaTable.lastOutcome),
          lastRunAt: excluded(recolhaTable.lastRunAt),
          empreitadaAnuncios: excluded(recolhaTable.empreitadaAnuncios),
        },
      });

  if (concursos.length === 0) return;

  const entidadeOf = new Map(
    lotes.map((lote) => [lote.concurso.entidadeDesignacao, lote.concurso.entidadeId]),
  );

  const entidades = [...new Set(concursos.map((concurso) => concurso.entidade))].map(
    (designacao) => ({ designacao, id: entidadeOf.get(designacao) ?? randomUUID() }),
  );

  const entidadeIdOf = new Map(entidades.map(({ designacao, id }) => [designacao, id]));

  await db
    .insert(entidadeAdjudicanteTable)
    .values(
      entidades.map(({ designacao, id }) => ({
        id,
        nipcFlag: true,
        designacao,
        designacaoNormalizada: designacao.toLowerCase(),
      })),
    )
    .onConflictDoUpdate({
      target: entidadeAdjudicanteTable.id,
      set: {
        designacao: excluded(entidadeAdjudicanteTable.designacao),
        designacaoNormalizada: excluded(entidadeAdjudicanteTable.designacaoNormalizada),
      },
    });

  await db
    .insert(concursoTable)
    .values(
      concursos.map((concurso) => ({
        id: concurso.id,
        entidadeId: entidadeIdOf.get(concurso.entidade)!,
        titulo: concurso.titulo,
        plataforma: concurso.plataforma,
        texto: concurso.texto,
        publicationDate: concurso.publicationDate,
        deadline: concurso.deadline,
        alterado: concurso.alterado,
        intencaoCancelamento: concurso.intencaoCancelamento,
        lotesAlterados: concurso.lotesAlterados,
      })),
    )
    .onConflictDoUpdate({
      target: concursoTable.id,
      set: {
        entidadeId: excluded(concursoTable.entidadeId),
        titulo: excluded(concursoTable.titulo),
        plataforma: excluded(concursoTable.plataforma),
        texto: excluded(concursoTable.texto),
        publicationDate: excluded(concursoTable.publicationDate),
        deadline: excluded(concursoTable.deadline),
        alterado: excluded(concursoTable.alterado),
        intencaoCancelamento: excluded(concursoTable.intencaoCancelamento),
        lotesAlterados: excluded(concursoTable.lotesAlterados),
        updatedAt: sql`now()`,
      },
    });

  // An alteração names the concurso's original anúncio, the first one that does not alter.
  const anuncios = concursos.flatMap((concurso) => {
    const origin = concurso.anuncios.find((anuncio) => !anuncio.altera);

    return concurso.anuncios.map((anuncio) => {
      if (anuncio.altera && origin === undefined)
        throw new Error("An alteração needs an original anúncio in the scenario.");

      return {
        id: anuncio.id,
        concursoId: concurso.id,
        fonte: "dr",
        identificacao: anuncio.id,
        numero: anuncio.numero,
        publicationDate: anuncio.publicationDate,
        link: anuncio.link,
        altersAnuncioId: anuncio.altera ? origin!.id : null,
        motivo: anuncio.altera ? anuncio.motivo : null,
        descricaoAlteracoes: anuncio.altera ? anuncio.descricaoAlteracoes : null,
        isCurrent: anuncio.isCurrent,
      };
    });
  });

  const insertAnuncios = (batch: typeof anuncios) =>
    batch.length === 0
      ? Promise.resolve()
      : db
          .insert(anuncioTable)
          .values(batch)
          .onConflictDoUpdate({
            target: anuncioTable.id,
            set: {
              numero: excluded(anuncioTable.numero),
              publicationDate: excluded(anuncioTable.publicationDate),
              link: excluded(anuncioTable.link),
              altersAnuncioId: excluded(anuncioTable.altersAnuncioId),
              motivo: excluded(anuncioTable.motivo),
              descricaoAlteracoes: excluded(anuncioTable.descricaoAlteracoes),
              isCurrent: excluded(anuncioTable.isCurrent),
            },
          });

  await insertAnuncios(anuncios.filter((anuncio) => anuncio.altersAnuncioId === null));
  await insertAnuncios(anuncios.filter((anuncio) => anuncio.altersAnuncioId !== null));

  await db
    .insert(loteTable)
    .values(
      lotes.map((lote) => ({
        id: lote.id,
        concursoId: lote.concurso.id,
        numero: lote.numero,
        obra: lote.obra,
        placeKind: lote.placeKind,
        placeId: lote.placeId,
        distritoCode: lote.distritoCode,
        localAnuncio: [],
        latitude: lote.latitude,
        longitude: lote.longitude,
        pointApproximate: lote.pointApproximate,
        valorCents: lote.valorCents,
        prazoExecucaoDias: lote.prazoExecucaoDias,
        categoriaCpv: lote.categoriaCpv,
      })),
    )
    .onConflictDoUpdate({
      target: loteTable.id,
      set: {
        concursoId: excluded(loteTable.concursoId),
        numero: excluded(loteTable.numero),
        obra: excluded(loteTable.obra),
        placeKind: excluded(loteTable.placeKind),
        placeId: excluded(loteTable.placeId),
        distritoCode: excluded(loteTable.distritoCode),
        latitude: excluded(loteTable.latitude),
        longitude: excluded(loteTable.longitude),
        pointApproximate: excluded(loteTable.pointApproximate),
        valorCents: excluded(loteTable.valorCents),
        prazoExecucaoDias: excluded(loteTable.prazoExecucaoDias),
        categoriaCpv: excluded(loteTable.categoriaCpv),
        updatedAt: sql`now()`,
      },
    });
}
