import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDisposableDatabase } from "../../../../../../tests/support/disposableDatabase.js";
import { InMemoryLoteCategoriaRepositorySpy } from "../../discovery.js";
import type { LoteCategoriaRepository } from "../../discovery.js";
import { DrizzleLoteCategoriaRepository } from "../../discovery.server.js";

// The kept contract test of the LoteCategoriaRepository pair: both adapters must behave the same.
type Harness = {
  repository: LoteCategoriaRepository;
  /** A company and a lote that the adapter may store a choice for. */
  company(): Promise<string>;
  lote(): Promise<string>;
  close(): Promise<void>;
};

const ana = { kind: "person", userId: "ana-user" } as const;

function contract(name: string, createHarness: () => Promise<Harness>) {
  describe(name + " lote categoria repository contract", () => {
    let harness: Harness;

    beforeEach(async () => {
      harness = await createHarness();
    });

    afterEach(async () => {
      await harness.close();
    });

    it("finds no categoria for a company that chose none", async () => {
      // result verification
      expect(
        await harness.repository.find(await harness.company(), await harness.lote()),
      ).toBeNull();
    });

    it("gives back the categoria the company set, and the later one after it is set again", async () => {
      const companyId = await harness.company();
      const loteId = await harness.lote();

      await harness.repository.set({ companyId, loteId, categoria: "1", setBy: ana });
      await harness.repository.set({ companyId, loteId, categoria: "5", setBy: ana });

      // result verification
      expect(await harness.repository.find(companyId, loteId)).toBe("5");
    });

    it("keeps one company's categoria out of another company's", async () => {
      const one = await harness.company();
      const other = await harness.company();
      const loteId = await harness.lote();

      await harness.repository.set({ companyId: one, loteId, categoria: "2", setBy: ana });

      // result verification
      expect(await harness.repository.find(other, loteId)).toBeNull();
    });

    it("removes only the company's own choice", async () => {
      const one = await harness.company();
      const other = await harness.company();
      const loteId = await harness.lote();

      await harness.repository.set({ companyId: one, loteId, categoria: "2", setBy: ana });
      await harness.repository.set({ companyId: other, loteId, categoria: "3", setBy: ana });
      await harness.repository.remove(one, loteId);

      // result verification
      expect(await harness.repository.find(one, loteId)).toBeNull();
      expect(await harness.repository.find(other, loteId)).toBe("3");
    });
  });
}

contract("The in-memory", async () => ({
  repository: new InMemoryLoteCategoriaRepositorySpy(),
  company: async () => randomUUID(),
  lote: async () => randomUUID(),
  close: async () => {},
}));

contract("The Drizzle", async () => {
  const database = await createDisposableDatabase();
  const { admin } = database;

  await admin.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Ana', 'ana@exemplo.test', true)`,
    [ana.userId],
  );

  return {
    repository: new DrizzleLoteCategoriaRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    ),
    async company() {
      const id = randomUUID();

      await admin.query(
        `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
         VALUES ($1, 'Prumod de teste', 'Rua de teste, 1', 'Leiria', 39.7436, -8.8071, 50)`,
        [id],
      );

      return id;
    },
    async lote() {
      const entidade = randomUUID();
      const concurso = randomUUID();
      const lote = randomUUID();

      await admin.query(
        `INSERT INTO entidade_adjudicante (id, nipc_flag, designacao, designacao_normalizada)
         VALUES ($1, true, 'Município de teste', 'municipio de teste')`,
        [entidade],
      );

      await admin.query(
        `INSERT INTO concurso (id, entidade_id, titulo, texto, publication_date, alterado, intencao_cancelamento, lotes_alterados)
         VALUES ($1, $2, 'Obra', '', '2026-12-02', false, false, false)`,
        [concurso, entidade],
      );

      await admin.query(
        `INSERT INTO lote (id, concurso_id, numero, obra, place_kind, place_id, local_anuncio, point_approximate)
         VALUES ($1, $2, 1, 'Obra', 'todoPais', 'pais:todo', '[]', false)`,
        [lote, concurso],
      );

      return lote;
    },
    close: () => database.close(),
  };
});
