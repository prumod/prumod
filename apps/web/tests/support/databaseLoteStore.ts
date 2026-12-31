import { createDb } from "@prumod/db";
import type { CategoriaId } from "@prumod/shared/categorias";
import { Company } from "../../src/shared/modules/company/company.js";
import type {
  ConcursoReadModel,
  PublicLoteReadModel,
  RecolhaReadModel,
} from "../../src/shared/modules/discovery/discovery.js";
import {
  DrizzleLoteCategoriaRepository,
  DrizzleLoteRepository,
  DrizzleRecolhaRepository,
  insertDiscoveryRows,
} from "../../src/shared/modules/discovery/discovery.server.js";
import { createDisposableDatabase } from "./disposableDatabase.js";
import type { DisposableDatabase } from "./disposableDatabase.js";
import { ANA, type LoteStore } from "./discoveryWorld.js";

export class DatabaseLoteStore implements LoteStore {
  private constructor(private readonly database: DisposableDatabase) {}

  static async create() {
    return new DatabaseLoteStore(await createDisposableDatabase());
  }

  async save(
    lotes: readonly PublicLoteReadModel[],
    concursos: readonly ConcursoReadModel[],
    recolhas: readonly RecolhaReadModel[],
  ) {
    const { admin, db } = this.database;

    await admin.query(
      "DELETE FROM lote_categoria_manual; DELETE FROM lote; DELETE FROM anuncio; DELETE FROM concurso; DELETE FROM entidade_adjudicante; DELETE FROM recolha_item; DELETE FROM recolha",
    );

    await insertDiscoveryRows(db, {
      lotes: [...lotes],
      concursos: [...concursos],
      recolhas: [...recolhas],
    });
  }

  async ensureCompany(company: Company) {
    const { admin } = this.database;

    await admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified")
       VALUES ($1, 'Ana', 'ana@exemplo.test', true) ON CONFLICT (id) DO NOTHING`,
      [ANA.userId],
    );

    await admin.query(
      `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
      [
        company.id,
        company.name,
        company.morada,
        company.location.value,
        company.location.latitude,
        company.location.longitude,
        company.radius,
      ],
    );
  }

  async updateCategoriaCpv(loteId: string, categoria: CategoriaId | null) {
    await this.database.admin.query("UPDATE lote SET categoria_cpv = $2 WHERE id = $1", [
      loteId,
      categoria,
    ]);
  }

  repository() {
    return new DrizzleLoteRepository(createDb({ DATABASE_URL: this.database.urlAs("cairn_web") }));
  }

  categoriaRepository() {
    return new DrizzleLoteCategoriaRepository(
      createDb({ DATABASE_URL: this.database.urlAs("cairn_web") }),
    );
  }

  recolhaRepository() {
    return new DrizzleRecolhaRepository(
      createDb({ DATABASE_URL: this.database.urlAs("cairn_web") }),
    );
  }

  async close() {
    await this.database.close();
  }
}
