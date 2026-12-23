import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import { empreitada, idIncmOf, lote } from "../../../../tests/support/anuncios";
import { parsedReal, realAnuncios } from "../../../../tests/support/realAnuncios";
import type { ParsedAnuncio } from "./anuncio";
import { Concurso } from "./Concurso.entity";
import { CpvTable } from "./cpvTable";
import { entidadeKey } from "./entidadeAdjudicante";

// Typical tests: joining anúncios to a concurso. The pairs of an original and its alteração are
// real public anúncios of the Diário da República (tests/fixtures/diarioDaRepublica/README.md).

const context = {
  places: PlaceCatalogue.caop2025(),
  cpvTable: CpvTable.current(),
  collectedAt: new Date("2026-12-02T10:30:00Z"),
  newId: randomUUID,
};

function opened(anuncio: ParsedAnuncio) {
  return Concurso.fromFirstAnuncio(anuncio, {
    ...context,
    entidade: {
      ...entidadeKey(anuncio.entidade.designacao, anuncio.entidade.nipcRaw),
      id: randomUUID(),
    },
  }).getOrThrow();
}

function numerosOf(concurso: Concurso) {
  return concurso.props.anuncios.map((anuncio) => anuncio.numero);
}

function currentOf(concurso: Concurso) {
  return concurso.props.anuncios.find((anuncio) => anuncio.isCurrent)?.numero;
}

describe("Concurso.applyAnuncio", () => {
  describe("an alteração after its original, both real", () => {
    const original = parsedReal(realAnuncios.moldeDeMeãs);
    const alteracao = parsedReal(realAnuncios.moldeDeMeãsAlterado);

    it("takes the data of the alteração, keeps the date of the original and marks the concurso «Alterado»", () => {
      // result verification
      const concurso = opened(original).applyAnuncio(alteracao, context).getOrThrow();

      expect(numerosOf(concurso)).toEqual(["15608/2026", "17369/2026"]);
      expect(currentOf(concurso)).toBe("17369/2026");
      expect(concurso.props.alterado).toBe(true);
      expect(concurso.props.publicationDate).toBe("2026-06-17");
      expect(concurso.props.deadline).toEqual(new Date("2026-07-13T22:59:00Z"));
    });

    it("keeps the id of each lote, and marks no lote change when the lote numbers are the same", () => {
      // state verification
      const before = opened(original);
      const after = before.applyAnuncio(alteracao, context).getOrThrow();

      expect(after.props.lotes.map((each) => [each.numero, each.id])).toEqual(
        before.props.lotes.map((each) => [each.numero, each.id]),
      );
      expect(after.props.lotesAlterados).toBe(false);
    });

    it("stores the motivo and the description of the alteração on its anúncio, never on the original", () => {
      // state verification
      const [first, second] = opened(original).applyAnuncio(alteracao, context).getOrThrow()
        .props.anuncios;

      expect(first).toMatchObject({
        motivo: null,
        descricaoAlteracoes: null,
        altersAnuncioId: null,
      });
      expect(second).toMatchObject({
        motivo: "Correção pelo eSender",
        altersAnuncioId: first!.id,
      });
      expect(second!.descricaoAlteracoes).toMatch(/^Modificação do prazo para a apresentação/);
    });

    it("changes nothing when the same alteração is applied again", () => {
      // state verification
      const once = opened(original).applyAnuncio(alteracao, context).getOrThrow();

      expect(once.applyAnuncio(alteracao, context).getOrThrow()).toBe(once);
      expect(once.applyAnuncio(original, context).getOrThrow()).toBe(once);
    });
  });

  describe("an alteração whose original the recolha does not hold, then the original", () => {
    const original = parsedReal(realAnuncios.moldeDeMeãs);
    const alteracao = parsedReal(realAnuncios.moldeDeMeãsAlterado);

    it("opens the concurso from the alteração, with the original as an entry of number and date only", () => {
      // result verification
      const concurso = opened(alteracao);
      const [header, current] = concurso.props.anuncios;

      expect(header).toMatchObject({
        numero: "15608/2026",
        publicationDate: "2026-06-17",
        link: null,
        collectedAt: null,
        isCurrent: false,
      });
      expect(current).toMatchObject({ numero: "17369/2026", isCurrent: true });
      expect(concurso.props.publicationDate).toBe("2026-06-17");
      expect(concurso.props.alterado).toBe(true);
      expect(concurso.props.lotes).toHaveLength(2);
    });

    it("gives the entry its link when the original arrives, and replaces nothing", () => {
      // state verification
      const before = opened(alteracao);
      const after = before.applyAnuncio(original, context).getOrThrow();

      expect(after.props.anuncios[0]).toMatchObject({
        numero: "15608/2026",
        link: original.link,
        collectedAt: context.collectedAt,
        isCurrent: false,
      });
      expect(currentOf(after)).toBe("17369/2026");
      expect(after.props.deadline).toEqual(before.props.deadline);
      expect(after.props.lotes).toEqual(before.props.lotes);
      expect(after.props.titulo).toBe(before.props.titulo);
    });
  });

  describe("a second pair without lotes, both real", () => {
    it("matches the implicit lote 1 of the original, which keeps its id, and moves the prazo", () => {
      // state verification
      const before = opened(parsedReal(realAnuncios.saneamento));

      const after = before
        .applyAnuncio(parsedReal(realAnuncios.saneamentoAlterado), context)
        .getOrThrow();

      expect(after.props.lotes.map((each) => each.id)).toEqual(
        before.props.lotes.map((each) => each.id),
      );
      expect(after.props.lotes).toHaveLength(1);
      expect(after.props.lotesAlterados).toBe(false);
      expect(after.props.deadline).toEqual(new Date("2026-11-18T18:00:00Z"));
    });
  });

  describe("a chain of alterações", () => {
    const first = empreitada("1001/2026", { publicationDate: "2026-11-25" });

    const second = empreitada("2002/2026", {
      publicationDate: "2026-12-01",
      alters: {
        identificacao: first.identificacao,
        numero: "1001/2026",
        publicationDate: "2026-11-25",
      },
      motivo: "Prorrogação do prazo",
      deadline: new Date("2026-12-15T17:00:00Z"),
    });

    const third = empreitada("2003/2026", {
      publicationDate: "2026-12-02",
      alters: {
        identificacao: second.identificacao,
        numero: "2002/2026",
        publicationDate: "2026-12-01",
      },
      deadline: new Date("2026-12-22T17:00:00Z"),
    });

    it("takes the data of the chain head and lists the anúncios oldest first", () => {
      // result verification
      const concurso = opened(first)
        .applyAnuncio(second, context)
        .getOrThrow()
        .applyAnuncio(third, context)
        .getOrThrow();

      expect(numerosOf(concurso)).toEqual(["1001/2026", "2002/2026", "2003/2026"]);
      expect(currentOf(concurso)).toBe("2003/2026");
      expect(concurso.props.deadline).toEqual(new Date("2026-12-22T17:00:00Z"));
    });

    it("replaces nothing when an older alteração arrives after a newer one", () => {
      // state verification
      const concurso = opened(first)
        .applyAnuncio(third, context)
        .getOrThrow()
        .applyAnuncio(second, context)
        .getOrThrow();

      expect(currentOf(concurso)).toBe("2003/2026");
      expect(concurso.props.deadline).toEqual(new Date("2026-12-22T17:00:00Z"));
      expect(concurso.props.anuncios.every((each) => each.link !== null)).toBe(true);
    });
  });

  describe("the lotes of the chain head", () => {
    const first = empreitada("1001/2026", {
      lotes: [lote({ numero: 1, obra: "Escola Norte" }), lote({ numero: 2, obra: "Escola Sul" })],
    });

    function alteredWith(...lotes: ReturnType<typeof lote>[]) {
      return empreitada("2002/2026", {
        alters: {
          identificacao: first.identificacao,
          numero: "1001/2026",
          publicationDate: "2026-11-25",
        },
        lotes,
      });
    }

    it("matches by number whatever the order, and takes the new data", () => {
      // state verification
      const before = opened(first);

      const after = before
        .applyAnuncio(
          alteredWith(
            lote({ numero: 2, obra: "Escola Sul revista", valorCents: 22_000_000 }),
            lote({ numero: 1, obra: "Escola Norte revista", valorCents: 11_000_000 }),
          ),
          context,
        )
        .getOrThrow();

      expect(after.props.lotes.map((each) => [each.id, each.obra, each.valorCents])).toEqual([
        [before.props.lotes[0]!.id, "Escola Norte revista", 11_000_000],
        [before.props.lotes[1]!.id, "Escola Sul revista", 22_000_000],
      ]);
      expect(after.props.lotesAlterados).toBe(false);
    });

    it.each([
      ["a new number", [1, 2, 3], [1, 2, 3]],
      ["a missing number", [1], [1, 2]],
      ["a renumbering that keeps the count", [1, 3], [1, 2, 3]],
    ])("sets «lotes alterados» for %s, and keeps every lote it had", (_, printed, expected) => {
      // result verification
      const before = opened(first);

      const after = before
        .applyAnuncio(alteredWith(...printed.map((numero) => lote({ numero }))), context)
        .getOrThrow();

      expect(after.props.lotes.map((each) => each.numero)).toEqual(expected);
      expect(after.props.lotes.slice(0, 2).map((each) => each.id)).toEqual(
        before.props.lotes.map((each) => each.id),
      );
      expect(after.props.lotesAlterados).toBe(true);
    });

    it("keeps the last data of a lote the head lacks", () => {
      // state verification
      const after = opened(first)
        .applyAnuncio(alteredWith(lote({ numero: 1 })), context)
        .getOrThrow();

      expect(after.props.lotes[1]).toMatchObject({ numero: 2, obra: "Escola Sul" });
    });

    it("keeps «lotes alterados» once set, even when a later anúncio prints the same numbers", () => {
      // state verification
      const flagged = opened(first)
        .applyAnuncio(alteredWith(lote({ numero: 1 })), context)
        .getOrThrow();

      const third = empreitada("2003/2026", {
        alters: { identificacao: "419902002", numero: "2002/2026", publicationDate: "2026-12-02" },
        lotes: [lote({ numero: 1 }), lote({ numero: 2 })],
      });

      expect(flagged.applyAnuncio(third, context).getOrThrow().props.lotesAlterados).toBe(true);
    });

    it("recomputes the categoria of the CPV of a matched lote", () => {
      // state verification
      const after = opened(first)
        .applyAnuncio(
          alteredWith(lote({ numero: 1, cpv: "45000000" }), lote({ numero: 2 })),
          context,
        )
        .getOrThrow();

      expect(after.props.lotes[0]).toMatchObject({ cpv: "45000000", categoriaCpv: null });
      expect(after.props.lotes[1]!.categoriaCpv).not.toBeNull();
    });
  });

  describe("the estado «Intenção de cancelamento»", () => {
    const first = empreitada("1001/2026");

    function cancelling(motivo: string | null) {
      return empreitada("2002/2026", {
        alters: {
          identificacao: first.identificacao,
          numero: "1001/2026",
          publicationDate: "2026-11-25",
        },
        motivo,
      });
    }

    it.each(["Intenção de cancelamento", " intenção DE cancelamento "])(
      "is set by the alteração motivo «%s», and no ⚠ is set with it",
      (motivo) => {
        // result verification
        const concurso = opened(first).applyAnuncio(cancelling(motivo), context).getOrThrow();

        expect(concurso.props.intencaoCancelamento).toBe(true);
        expect(concurso.props.lotesAlterados).toBe(false);
      },
    );

    it("is not set by another motivo, and stays once set", () => {
      // state verification
      const other = opened(first)
        .applyAnuncio(cancelling("Prorrogação do prazo"), context)
        .getOrThrow();

      const set = opened(first)
        .applyAnuncio(cancelling("Intenção de cancelamento"), context)
        .getOrThrow();

      const later = empreitada("2003/2026", {
        alters: { identificacao: "419902002", numero: "2002/2026", publicationDate: "2026-12-02" },
        motivo: "Prorrogação do prazo",
      });

      expect(other.props.intencaoCancelamento).toBe(false);
      expect(set.applyAnuncio(later, context).getOrThrow().props.intencaoCancelamento).toBe(true);
    });
  });

  describe("an alteração that would close a loop", () => {
    const first = empreitada("1001/2026");

    function altering(numero: string, altered: string, publicationDate = "2026-12-01") {
      return empreitada(numero, {
        publicationDate,
        alters: { identificacao: idIncmOf(altered), numero: altered, publicationDate },
      });
    }

    it("refuses to open a concurso from an anúncio that alters itself", () => {
      // result verification
      const result = Concurso.fromFirstAnuncio(altering("2002/2026", "2002/2026"), {
        ...context,
        entidade: { ...entidadeKey("Município", null), id: randomUUID() },
      });

      expect(result.isOk).toBe(false);
      expect(result.isOk ? null : result.error._tag).toBe("AlteracaoCycle");
    });

    it("refuses an anúncio that alters itself, and changes nothing", () => {
      // result verification
      const concurso = opened(first);
      const result = concurso.applyAnuncio(altering("2002/2026", "2002/2026"), context);

      expect(result.isOk ? null : result.error._tag).toBe("AlteracaoCycle");
      expect(concurso.props.anuncios).toHaveLength(1);
    });

    it("refuses a header-only anúncio that arrives claiming to alter the anúncio that alters it", () => {
      // result verification
      // 2002 alters 1001 (header-only); then 1001 arrives claiming to alter 2002.
      const concurso = opened(altering("2002/2026", "1001/2026"));

      const result = concurso.applyAnuncio(
        altering("1001/2026", "2002/2026", "2026-11-25"),
        context,
      );

      expect(result.isOk ? null : result.error._tag).toBe("AlteracaoCycle");
      expect(concurso.props.anuncios.map((each) => each.link === null)).toEqual([true, false]);
    });

    it("refuses a longer loop: the anúncio claims to alter one that alters one that alters it", () => {
      // result verification
      // 1001 <- 2002 <- 2003 (2003 opens it, 2002 header-only, 1001 header-only is not held)
      const concurso = opened(altering("2003/2026", "2002/2026"))
        .applyAnuncio(altering("2002/2026", "1001/2026"), context)
        .getOrThrow();

      const result = concurso.applyAnuncio(
        altering("1001/2026", "2003/2026", "2026-11-25"),
        context,
      );

      expect(result.isOk ? null : result.error._tag).toBe("AlteracaoCycle");
    });
  });

  describe("two alterações of the same anúncio", () => {
    const first = empreitada("1001/2026", { publicationDate: "2026-11-25" });

    function fork(numero: string, publicationDate: string, deadline: string) {
      return empreitada(numero, {
        publicationDate,
        deadline: new Date(deadline),
        alters: {
          identificacao: first.identificacao,
          numero: "1001/2026",
          publicationDate: "2026-11-25",
        },
      });
    }

    const earlier = fork("2002/2026", "2026-12-01", "2026-12-20T17:00:00Z");
    const later = fork("2003/2026", "2026-12-02", "2026-12-30T17:00:00Z");

    it.each([
      ["the earlier first", [earlier, later]],
      ["the later first", [later, earlier]],
    ])("makes the latest published the head, whichever arrives first (%s)", (_, order) => {
      // result verification
      const concurso = order.reduce(
        (joined, anuncio) => joined.applyAnuncio(anuncio, context).getOrThrow(),
        opened(first),
      );

      expect(currentOf(concurso)).toBe("2003/2026");
      expect(concurso.props.deadline).toEqual(new Date("2026-12-30T17:00:00Z"));
      expect(numerosOf(concurso)).toEqual(["1001/2026", "2002/2026", "2003/2026"]);
      expect(concurso.props.anuncios.filter((each) => each.isCurrent)).toHaveLength(1);
    });

    it.each([
      ["2002 first", ["2002/2026", "2003/2026"]],
      ["2003 first", ["2003/2026", "2002/2026"]],
    ])("breaks a tie of the day by the larger IdIncm, whichever arrives first (%s)", (_, order) => {
      // result verification
      const sameDay = new Map(
        ["2002/2026", "2003/2026"].map((numero) => [
          numero,
          fork(
            numero,
            "2026-12-01",
            numero === "2003/2026" ? "2026-12-30T17:00:00Z" : "2026-12-20T17:00:00Z",
          ),
        ]),
      );

      const concurso = order.reduce(
        (joined, numero) => joined.applyAnuncio(sameDay.get(numero)!, context).getOrThrow(),
        opened(first),
      );

      expect(currentOf(concurso)).toBe("2003/2026");
      expect(concurso.props.deadline).toEqual(new Date("2026-12-30T17:00:00Z"));
    });

    it("compares the IdIncm as a number: 99999 comes before 100000, as the Diário numbers them", () => {
      // result verification
      const shorter = fork("99999/2026", "2026-12-01", "2026-12-20T17:00:00Z");
      const longer = fork("100000/2026", "2026-12-01", "2026-12-30T17:00:00Z");

      for (const order of [
        [shorter, longer],
        [longer, shorter],
      ]) {
        const concurso = order.reduce(
          (joined, anuncio) => joined.applyAnuncio(anuncio, context).getOrThrow(),
          opened(first),
        );

        expect(numerosOf(concurso)).toEqual(["1001/2026", "99999/2026", "100000/2026"]);
        expect(currentOf(concurso)).toBe("100000/2026");
      }
    });
  });

  describe("what changed since the concurso was restored", () => {
    const first = empreitada("1001/2026", {
      lotes: [lote({ numero: 1, obra: "Escola Norte" }), lote({ numero: 2, obra: "Escola Sul" })],
    });

    const altering = (lotes: ReturnType<typeof lote>[]) =>
      empreitada("2002/2026", {
        alters: {
          identificacao: first.identificacao,
          numero: "1001/2026",
          publicationDate: "2026-11-25",
        },
        lotes,
      });

    function stored() {
      const concurso = opened(first);

      return Concurso.restore(concurso.id, concurso.props, "1");
    }

    it("is nothing right after the concurso is restored", () => {
      // result verification
      expect(stored().changes()).toEqual({
        newAnuncios: [],
        updatedAnuncios: [],
        newLotes: [],
        updatedLotes: [],
      });
    });

    it("is the new anúncio, the original that stops being current and the lotes whose data changed", () => {
      // result verification
      const changes = stored()
        .applyAnuncio(
          altering([
            lote({ numero: 1, obra: "Escola Norte revista" }),
            lote({ numero: 2, obra: "Escola Sul" }),
          ]),
          context,
        )
        .getOrThrow()
        .changes();

      expect(changes.newAnuncios.map((each) => each.numero)).toEqual(["2002/2026"]);
      expect(changes.updatedAnuncios.map((each) => each.numero)).toEqual(["1001/2026"]);
      expect(changes.newLotes).toEqual([]);
      expect(changes.updatedLotes.map((each) => each.numero)).toEqual([1]);
    });

    it("leaves out a lote that the head lacks, and counts a lote it adds as new", () => {
      // result verification
      const changes = stored()
        .applyAnuncio(
          altering([lote({ numero: 1, obra: "Escola Norte" }), lote({ numero: 3 })]),
          context,
        )
        .getOrThrow()
        .changes();

      expect(changes.newLotes.map((each) => each.numero)).toEqual([3]);
      expect(changes.updatedLotes).toEqual([]);
    });

    it("is only the entry that a late original completes", () => {
      // result verification
      const concurso = opened(altering([lote({ numero: 1 })]));

      const changes = Concurso.restore(concurso.id, concurso.props, "1")
        .applyAnuncio(first, context)
        .getOrThrow()
        .changes();

      expect(changes.newAnuncios).toEqual([]);
      expect(changes.updatedAnuncios.map((each) => [each.numero, each.link !== null])).toEqual([
        ["1001/2026", true],
      ]);
      expect(changes.newLotes).toEqual([]);
      expect(changes.updatedLotes).toEqual([]);
    });

    it("is everything for a concurso that was never saved, and nothing once committed", () => {
      // state verification
      const concurso = opened(first);

      expect(concurso.changes().newLotes).toHaveLength(2);
      expect(concurso.committed("1").changes().newLotes).toEqual([]);
      expect(concurso.committed("1").props).toEqual(concurso.props);
    });
  });
});
