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

  describe("an alteração that bridges two concursos the recolha holds apart", () => {
    // 1001 sits in one concurso; 2003, which alters 2002, opened another with 2002 as a header-only
    // entry. When 2002 (which alters 1001) arrives, no concurso can take it without a duplicate row.
    async function bridgedWorld() {
      const world = new RecolhaWorld();
      const earlier = new Date("2026-11-25T10:00:00Z");

      await world.holds([empreitada("1001/2026", { publicationDate: "2026-11-25" })], earlier);
      await world.holds(
        [
          empreitada("2003/2026", {
            publicationDate: "2026-12-02",
            entidade: { designacao: "Outra entidade", nipcRaw: null },
            alters: {
              identificacao: idIncmOf("2002/2026"),
              numero: "2002/2026",
              publicationDate: "2026-12-01",
            },
          }),
        ],
        earlier,
      );
      await world.leaveUnread(
        "2002/2026",
        "alteracao",
        "2026-12-01",
        empreitada("2002/2026", { publicationDate: "2026-12-01", alters: altered }),
      );
      await world.leaveUnread(
        "28470/2026",
        "alteracao",
        "2026-12-01",
        empreitada("28470/2026", {
          publicationDate: "2026-12-01",
          entidade: { designacao: "Terceira entidade", nipcRaw: null },
        }),
      );

      return world;
    }

    it("leaves the bridging item «por ler» with its own reason and still stores the items after it", async () => {
      // state verification
      const world = await bridgedWorld();

      expect(await world.replay()).toBe(1);
      expect(await world.recolhas.findItem("dr", idIncmOf("2002/2026"))).toMatchObject({
        status: "porLer",
        lastError: "bridgesConcursos",
        attempts: 2,
      });
      expect(await world.concursoWith("28470/2026")).toBeDefined();
      expect(world.concursos.all()).toHaveLength(3);
    });

    it("changes neither concurso, and fails with the content-free «anuncioUnreadable» alert", async () => {
      // result verification
      const world = await bridgedWorld();
      const before = world.concursos.all().map((each) => each.props);

      expect(await world.replay()).toBe(1);
      expect(
        world.concursos
          .all()
          .slice(0, 2)
          .map((each) => each.props),
      ).toEqual(before);
      expect(JSON.parse(world.log.at(-1)!)).toEqual({
        event: "collection_failed",
        reason: "anuncioUnreadable",
      });
    });
  });

  describe("the count of empreitadas of each date", () => {
    const aWorld = async () => {
      const world = new RecolhaWorld();

      // Two dates, each left with «por ler» items; their anúncios are independent originals.
      for (const [numero, date, entidade] of [
        ["1001/2026", "2026-11-20", "Primeira entidade"],
        ["2002/2026", "2026-12-01", "Segunda entidade"],
        ["2003/2026", "2026-12-01", "Terceira entidade"],
      ] as const)
        await world.leaveUnread(
          numero,
          "alteracao",
          date,
          empreitada(numero, {
            publicationDate: date,
            entidade: { designacao: entidade, nipcRaw: null },
          }),
        );

      return world;
    };

    it("is refreshed as soon as a date is replayed, so a failure on a later date leaves it right", async () => {
      // state verification
      const world = await aWorld();

      world.source.failReadingWith(idIncmOf("2003/2026"), new TypeError("a dropped connection"));

      expect(await world.replay()).toBe(1);
      expect(await world.stateOf("2026-11-20")).toBe("correuComConcursos");
      expect((await world.recolhas.find("2026-11-20"))?.empreitadaAnuncios).toBe(1);
    });

    it("heals on the next replay the date that the interrupted one left half-counted", async () => {
      // state verification
      const world = await aWorld();

      world.source.failReadingWith(idIncmOf("2003/2026"), new TypeError("a dropped connection"));
      await world.replay();

      // 2002 was stored before the failure, but its date was not counted.
      expect((await world.recolhas.find("2026-12-01"))?.empreitadaAnuncios).toBe(0);

      world.source.failReadingWith(idIncmOf("2003/2026"), null);

      expect(await world.replay()).toBe(0);
      expect((await world.recolhas.find("2026-12-01"))?.empreitadaAnuncios).toBe(2);
      expect((await world.recolhas.find("2026-11-20"))?.empreitadaAnuncios).toBe(1);
    });

    it("reconciles a date whose count is stale even when none of its items is «por ler» any more", async () => {
      // state verification
      const world = await aWorld();

      await world.replay();
      await world.storeUncounted("1002/2026", "2026-11-20");

      expect((await world.recolhas.find("2026-11-20"))?.empreitadaAnuncios).toBe(1);
      expect(await world.replay()).toBe(0);
      expect((await world.recolhas.find("2026-11-20"))?.empreitadaAnuncios).toBe(2);
    });
  });
});
