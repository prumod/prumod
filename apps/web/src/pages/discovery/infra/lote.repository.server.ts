import { and, between, eq, isNull, or, sql } from "drizzle-orm";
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

/** Reads the lotes with one query that narrows by the box around the company. */
export class DrizzleLoteRepository implements LoteRepository {
  constructor(private readonly db: Database) {}

  async findCandidates({ box }: Narrowing) {
    const rows = await this.db
      .select({
        lote: loteTable,
        concurso: concursoTable,
        // As text, so the Worker and Node both give «2026-12-02»: the driver returns a date column as
        // a string in Node and not in the Worker.
        publicationDate: sql<string>`${concursoTable.publicationDate}::text`,
      })
      .from(loteTable)
      .innerJoin(concursoTable, eq(concursoTable.id, loteTable.concursoId))
      .where(
        or(
          isNull(loteTable.latitude),
          and(
            between(loteTable.latitude, box.minLatitude, box.maxLatitude),
            between(loteTable.longitude, box.minLongitude, box.maxLongitude),
          ),
        ),
      );

    return rows.map(({ lote, concurso, publicationDate }): CandidateLote => ({
      id: lote.id,
      numero: lote.numero,
      obra: lote.obra,
      placeKind: placeKindOf(lote.placeKind),
      placeId: lote.placeId,
      distritoCode: lote.distritoCode,
      latitude: lote.latitude,
      longitude: lote.longitude,
      valorCents: lote.valorCents,
      // SAFETY: the lote_categoria_cpv_check constraint allows only the five categoria ids or null.
      categoriaCpv: lote.categoriaCpv as CategoriaId | null,
      concurso: {
        id: concurso.id,
        titulo: concurso.titulo,
        publicationDate,
        deadline: concurso.deadline,
        intencaoCancelamento: concurso.intencaoCancelamento,
        lotesAlterados: concurso.lotesAlterados,
      },
    }));
  }
}
