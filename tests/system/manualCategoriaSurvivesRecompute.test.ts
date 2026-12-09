// This folder sits outside the workspaces, so it reaches the packages by path.
import { createDb } from "../../packages/db/src/index";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anuncioText } from "../../apps/collector/tests/support/controlledDiarioDaRepublica";
import { SystemWorld } from "../../apps/collector/tests/support/systemWorld";
import { DrizzleLoteCategoriaRepository } from "../../apps/web/src/shared/modules/discovery/discovery.server";
import { seedCompany } from "../../apps/web/src/shared/modules/company/company.server";

// Typical test (risk decision, PRD rule 11 of the manual categoria, design #205): the collector's
// recompute of the lotes' categorias from the CPV table never touches a company's manual choice.
// The protection is structural (the collector has no grant on `lote_categoria_manual`), so only a
// run on the real database, as cairn_collector, shows that both stay as they should. It lives at
// the repository root, outside both apps, with the other system tests.

let system: SystemWorld;

beforeEach(async () => {
  system = await SystemWorld.start();
});

afterEach(async () => {
  await system.close();
});

describe("The collector's categoria recompute", () => {
  it("gives the lote its CPV categoria again and keeps the company's manual categoria", async () => {
    await seedCompany(createDb({ DATABASE_URL: system.database.urlAs() }), {
      name: "Prumod de teste",
      morada: "Rua de teste, 1",
      locationLabel: "Leiria",
      latitude: 39.7436,
      longitude: -8.8071,
    });

    system.diarioDaRepublica.publish(
      "28442/2026",
      anuncioText("28442/2026", "Empreitada de Obras Públicas", "Escola de teste"),
    );

    expect(await system.collect()).toBe(0);

    const admin = system.database.admin;
    const company = (await admin.query<{ id: string }>("SELECT id FROM company")).rows[0]!.id;

    const stored = (
      await admin.query<{ id: string; categoria_cpv: string | null }>(
        "SELECT id, categoria_cpv FROM lote",
      )
    ).rows;

    expect(stored).toHaveLength(1);

    const [row] = stored;

    if (row === undefined) throw new Error("The collector stored no lote.");

    const { id: loteId, categoria_cpv: fromCpv } = row;

    expect(fromCpv).not.toBeNull();

    // The company chooses another categoria than the CPV's.
    const manual = fromCpv === "1" ? "2" : "1";

    await admin.query(
      `INSERT INTO lote_categoria_manual (company_id, lote_id, categoria, set_by_actor)
       VALUES ($1, $2, $3, 'person')`,
      [company, loteId, manual],
    );

    const chosenAt = (
      await admin.query<{ set_at: Date }>("SELECT set_at FROM lote_categoria_manual")
    ).rows[0]!.set_at;

    // The table the stored categorias come from is no longer the applied one: the next run reads
    // every categoria again, and the stored one is wrong until then.
    await admin.query("UPDATE lote SET categoria_cpv = NULL");
    await admin.query("DELETE FROM cpv_table_state");

    expect(await system.collect()).toBe(0);

    // result verification
    const recomputed = await admin.query<{ categoria_cpv: string | null }>(
      "SELECT categoria_cpv FROM lote",
    );

    expect(recomputed.rows).toEqual([{ categoria_cpv: fromCpv }]);

    const kept = await admin.query<{ categoria: string; set_at: Date }>(
      "SELECT categoria, set_at FROM lote_categoria_manual",
    );

    expect(kept.rows).toEqual([{ categoria: manual, set_at: chosenAt }]);

    const web = createDb({ DATABASE_URL: system.database.urlAs("cairn_web") });

    expect(await new DrizzleLoteCategoriaRepository(web).find(company, loteId)).toBe(manual);
  });
});
