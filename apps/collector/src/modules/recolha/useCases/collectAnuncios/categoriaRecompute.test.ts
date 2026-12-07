import { cpvPrefixTable } from "@prumod/shared/categorias";
import { describe, expect, it } from "vitest";
import { empreitada, lote } from "../../../../../tests/support/anuncios";
import { RecolhaWorld } from "../../../../../tests/support/recolhaWorld";
import { CpvTable } from "../../recolha";

// Typical tests: when the collector reads every lote's categoria again, and what it leaves alone.

const changedTable = new CpvTable([
  ...cpvPrefixTable,
  { prefix: "45453000", categoria: "1", label: "Obras de revisão geral" },
]);

async function worldWithALote() {
  const world = new RecolhaWorld();

  await world.holds(
    [
      empreitada("1001/2026", {
        lotes: [lote({ cpv: "45453000" }), lote({ numero: 2, cpv: "45214210" })],
      }),
    ],
    new Date("2026-11-25T10:00:00Z"),
  );

  return world;
}

function categoriasOf(world: RecolhaWorld) {
  return world.concursos.all()[0]!.props.lotes.map((each) => each.categoriaCpv);
}

describe("CategoriaRecomputeService", () => {
  it("reads the categorias again on the first run, which has no applied hash", async () => {
    // state verification
    const world = await worldWithALote();

    world.useCpvTable(changedTable);
    await world.collect();

    expect(categoriasOf(world)).toEqual(["1", "1"]);
    expect(await world.cpvState.appliedHash()).toBe(await changedTable.hash());
  });

  it("reads them again only when the table's hash changed", async () => {
    // communication verification
    const world = await worldWithALote();

    await world.collect();
    await world.collect();
    world.useCpvTable(changedTable);
    await world.collect();
    await world.collect();

    expect(world.concursos.callsTo("recomputeCategoriasCpv")).toHaveLength(2);
  });

  it("changes only the categoria of the CPV of a lote, not the lote's other data", async () => {
    // state verification
    const world = await worldWithALote();
    const before = world.concursos.all()[0]!;

    world.useCpvTable(changedTable);
    await world.collect();

    const after = world.concursos.all()[0]!;

    expect(after.props.lotes.map((each) => ({ ...each, categoriaCpv: null }))).toEqual(
      before.props.lotes.map((each) => ({ ...each, categoriaCpv: null })),
    );
    expect({ ...after.props, lotes: [] }).toEqual({ ...before.props, lotes: [] });
  });
});
