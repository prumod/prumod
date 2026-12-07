import { describe, expect, it } from "vitest";
import { empreitada, idIncmOf, lote } from "../../../../../tests/support/anuncios";
import { RecolhaWorld } from "../../../../../tests/support/recolhaWorld";

// Typical tests: the replay of the «por ler» items, beyond the scenario that the feature binds.

const altered = {
  identificacao: idIncmOf("1001/2026"),
  numero: "1001/2026",
  publicationDate: "2026-11-25",
};

async function worldWithAnAlteracaoLeftUnread() {
  const world = new RecolhaWorld();
  const earlier = new Date("2026-11-25T10:00:00Z");

  await world.holds([empreitada("1001/2026", { publicationDate: "2026-11-25" })], earlier);
  await world.leaveUnread(
    "2002/2026",
    "alteracao",
    "2026-12-01",
    empreitada("2002/2026", { publicationDate: "2026-12-01", alters: altered }),
  );

  return world;
}

describe("ReplayUnreadUseCase", () => {
  it("stores the originals before their alterações, whatever the order of their numbers", async () => {
    // state verification
    const world = new RecolhaWorld();

    // The alteração has the smaller IdIncm, but the original was published first.
    await world.leaveUnread(
      "1001/2026",
      "alteracao",
      "2026-12-01",
      empreitada("1001/2026", {
        publicationDate: "2026-12-01",
        alters: {
          identificacao: idIncmOf("2002/2026"),
          numero: "2002/2026",
          publicationDate: "2026-11-25",
        },
      }),
    );
    await world.leaveUnread(
      "2002/2026",
      "semLotes",
      "2026-11-25",
      empreitada("2002/2026", { publicationDate: "2026-11-25" }),
    );

    expect(await world.replay()).toBe(0);
    expect(world.concursos.all()).toHaveLength(1);
    expect(world.concursos.all()[0]!.props.anuncios.map((each) => each.numero)).toEqual([
      "2002/2026",
      "1001/2026",
    ]);
  });

  it("refreshes the date's count, so the date reads «correu com concursos», and keeps its outcome", async () => {
    // state verification
    const world = await worldWithAnAlteracaoLeftUnread();

    expect(await world.stateOf("2026-12-01")).toBe("correuSemConcursos");

    await world.replay();

    expect(await world.stateOf("2026-12-01")).toBe("correuComConcursos");
    expect((await world.recolhas.find("2026-12-01"))?.lastOutcome).toBe("ok");
  });

  it("counts the attempt and keeps the first sighting of an item", async () => {
    // state verification
    const world = await worldWithAnAlteracaoLeftUnread();
    const before = await world.recolhas.findItem("dr", idIncmOf("2002/2026"));

    await world.replay();

    const after = await world.recolhas.findItem("dr", idIncmOf("2002/2026"));

    expect(after).toMatchObject({ status: "empreitada", lastError: null, attempts: 2 });
    expect(after?.firstSeenAt).toEqual(before?.firstSeenAt);
  });

  it("leaves an item «por ler» with its new reason, and fails, when the parser still cannot read it", async () => {
    // result verification
    const world = await worldWithAnAlteracaoLeftUnread();

    world.publish("2002/2026", { kind: "unreadable", reason: "noLotes" });

    expect(await world.replay()).toBe(1);
    expect(await world.recolhas.findItem("dr", idIncmOf("2002/2026"))).toMatchObject({
      status: "porLer",
      lastError: "noLotes",
      attempts: 2,
    });
    expect(JSON.parse(world.log.at(-1)!)).toEqual({
      event: "collection_failed",
      reason: "anuncioUnreadable",
    });
  });

  it("leaves an item that the source cannot deliver now «por ler», and fails", async () => {
    // result verification
    const world = await worldWithAnAlteracaoLeftUnread();

    world.publish("2002/2026", { kind: "unavailable" });

    expect(await world.replay()).toBe(1);
    expect(await world.recolhas.findItem("dr", idIncmOf("2002/2026"))).toMatchObject({
      status: "porLer",
      attempts: 1,
    });
    expect(JSON.parse(world.log.at(-1)!)).toEqual({
      event: "collection_failed",
      reason: "anuncioUnavailable",
    });
  });

  it("reports how many items it read, and no content of any anúncio", async () => {
    // communication verification
    const world = await worldWithAnAlteracaoLeftUnread();

    await world.replay();

    expect(world.log).toEqual([JSON.stringify({ event: "replay_done", replayed: 1 })]);
  });

  it("succeeds with nothing to read when no item is «por ler»", async () => {
    // result verification
    const world = new RecolhaWorld();

    world.publish("1001/2026", {
      kind: "empreitada",
      anuncio: empreitada("1001/2026", { lotes: [lote()] }),
    });

    expect(await world.replay()).toBe(0);
    expect(world.concursos.all()).toHaveLength(0);
    expect(world.log).toEqual([JSON.stringify({ event: "replay_done", replayed: 0 })]);
  });
});
