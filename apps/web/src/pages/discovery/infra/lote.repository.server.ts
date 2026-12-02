import { and, between, eq, gt, gte, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { concursoTable, loteTable } from "@prumod/db/schema/concursos";
import type { CategoriaId } from "@prumod/shared/categorias";
import { lotePlaceKinds } from "../domain/candidateLote.js";
import type { CandidateLote, LotePlaceKind } from "../domain/candidateLote.js";
import type { LoteRepository, Narrowing } from "../useCases/listLotes/lote.repository.js";

function placeKindOf(value: string): LotePlaceKind {
  const kind = lotePlaceKinds.find((each) => each === value);

  if (kind === undefined) throw new Error("Unknown lote place kind: " + value);

  return kind;
}

/** Reads the lotes with one query that narrows by the box around the company, the publication dates and the prazo. */
export class DrizzleLoteRepository implements LoteRepository {
  constructor(private readonly db: Database) {}

  async findCandidates({ box, publicationDate, deadlineNotBefore }: Narrowing) {
    const rows = await this.db
      .select({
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
        categoriaCpv: loteTable.categoriaCpv,
        concursoId: concursoTable.id,
        titulo: concursoTable.titulo,
        // As text in a fixed format, so the Worker and Node both give «2026-12-02»: the driver
        // returns a date column as a string in Node and not in the Worker.
        publicationDate: sql<string>`to_char(${concursoTable.publicationDate}, 'YYYY-MM-DD')`,
        deadline: concursoTable.deadline,
        intencaoCancelamento: concursoTable.intencaoCancelamento,
        lotesAlterados: concursoTable.lotesAlterados,
      })
      .from(loteTable)
      .innerJoin(concursoTable, eq(concursoTable.id, loteTable.concursoId))
      .where(
        and(
          or(
            isNull(loteTable.latitude),
            and(
              between(loteTable.latitude, box.minLatitude, box.maxLatitude),
              between(loteTable.longitude, box.minLongitude, box.maxLongitude),
            ),
          ),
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

    return rows.map((row): CandidateLote => ({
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
      // SAFETY: the lote_categoria_cpv_check constraint allows only the five categoria ids or null.
      categoriaCpv: row.categoriaCpv as CategoriaId | null,
      concurso: {
        id: row.concursoId,
        titulo: row.titulo,
        publicationDate: row.publicationDate,
        deadline: row.deadline,
        intencaoCancelamento: row.intencaoCancelamento,
        lotesAlterados: row.lotesAlterados,
      },
    }));
  }
}
