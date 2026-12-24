import { createDb } from "@prumod/db";
import { PlaceCatalogue } from "@prumod/shared/places";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../tests/support/disposableDatabase.js";
import {
  randomSearch,
  randomWorld,
  type ListingWorld,
} from "../../../../../../tests/support/randomListing.js";
import { insertDiscoveryRows } from "../../infra/outgoing/seed/insertDiscoveryRows.server.js";
import { DrizzleLoteRepository } from "../../repos/lote/DrizzleLoteRepository.server.js";
import { InMemoryLoteRepositorySpy } from "../../repos/lote/InMemoryLoteRepositorySpy.js";
import { InMemoryLoteCategoriaRepositorySpy } from "../../repos/loteCategoria/InMemoryLoteCategoriaRepositorySpy.js";
import { InMemoryRecolhaRepositorySpy } from "../../repos/recolha/InMemoryRecolhaRepositorySpy.js";
import { ListLotesUseCase } from "./listLotes.useCase.js";

// Typical test (helper, docs/research/formal-discovery-listing.md, H1 and H7): the listing over the
// real SQL narrowing of DrizzleLoteRepository equals the listing over every lote, unnarrowed, in
// memory. All worlds share one database, so each company's candidates also hold the other worlds'
// concursos, and a decoy company's manual categorias sit on every lote (noninterference, ADR 0002).

const places = PlaceCatalogue.caop2025();
const worldCount = Number(process.env.LISTING_DB_WORLDS ?? 6);
const searchesPerWorld = Number(process.env.LISTING_DB_SEARCHES ?? 20);
const setBy = { kind: "person", userId: "ana-user" } as const;
const decoyCompany = "00000000-0000-4000-8000-00000000dec0";

const worlds: ListingWorld[] = Array.from({ length: worldCount }, (_, index) =>
  randomWorld(1000 + index, 25),
);

let database: DisposableDatabase;

async function insertCompany(id: string) {
  await database.admin.query(
    `INSERT INTO company (id, name, morada, location_label, latitude, longitude, radius_km)
     VALUES ($1, 'Prumod de teste', 'Rua de teste, 1', 'Leiria', 39.7436, -8.8071, 50)`,
    [id],
  );
}

beforeAll(async () => {
  database = await createDisposableDatabase();
  await insertCompany(decoyCompany);

  for (const world of worlds) {
    await insertDiscoveryRows(database.db, {
      lotes: world.lotes,
      concursos: world.concursos,
      recolhas: [],
    });
    await insertCompany(world.context.company.id);

    for (const [loteId, categoria] of world.manual)
      await database.admin.query(
        `INSERT INTO lote_categoria_manual (company_id, lote_id, categoria, set_by_actor)
         VALUES ($1, $2, $3, 'person')`,
        [world.context.company.id, loteId, categoria],
      );

    // The decoy chooses a categoria on every lote that differs from the viewing company's.
    for (const lote of world.lotes)
      await database.admin.query(
        `INSERT INTO lote_categoria_manual (company_id, lote_id, categoria, set_by_actor)
         VALUES ($1, $2, $3, 'person')`,
        [decoyCompany, lote.id, world.manual.get(lote.id) === "5" ? "4" : "5"],
      );
  }
}, 120_000);

afterAll(async () => {
  await database?.close();
});

describe("ListLotesUseCase over the Drizzle narrowing", () => {
  it("lists what the unnarrowed in-memory listing lists, for every world and search", async () => {
    const everyLote = worlds.flatMap((world) => world.lotes);
    const web = createDb({ DATABASE_URL: database.urlAs("cairn_web") });

    for (const world of worlds) {
      const categorias = new InMemoryLoteCategoriaRepositorySpy();

      for (const [loteId, categoria] of world.manual)
        await categorias.set({ companyId: world.context.company.id, loteId, categoria, setBy });

      const inMemory = new ListLotesUseCase({
        lotes: new InMemoryLoteRepositorySpy(everyLote, [], categorias),
        recolhas: new InMemoryRecolhaRepositorySpy([]),
        places,
      });

      const drizzle = new ListLotesUseCase({
        lotes: new DrizzleLoteRepository(web),
        recolhas: new InMemoryRecolhaRepositorySpy([]),
        places,
      });

      for (let searchSeed = 0; searchSeed < searchesPerWorld; searchSeed += 1) {
        const search = randomSearch(world, searchSeed);

        // result verification
        expect(
          (await drizzle.execute(world.context, search)).getOrThrow(),
          `world ${world.seed}, search ${searchSeed}`,
        ).toEqual((await inMemory.execute(world.context, search)).getOrThrow());
      }
    }
  }, 300_000);
});
