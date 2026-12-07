import { randomUUID } from "node:crypto";
import { PlaceCatalogue } from "@prumod/shared/places";
import { describe, expect, it } from "vitest";
import { empreitada, lote } from "../../../../tests/support/anuncios";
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
  });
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
      const concurso = opened(original).applyAnuncio(alteracao, context);

      expect(numerosOf(concurso)).toEqual(["15608/2026", "17369/2026"]);
      expect(currentOf(concurso)).toBe("17369/2026");
      expect(concurso.props.alterado).toBe(true);
      expect(concurso.props.publicationDate).toBe("2026-06-17");
      expect(concurso.props.deadline).toEqual(new Date("2026-07-13T22:59:00Z"));
    });

    it("keeps the id of each lote, and marks no lote change when the lote numbers are the same", () => {
      // state verification
      const before = opened(original);
      const after = before.applyAnuncio(alteracao, context);

      expect(after.props.lotes.map((each) => [each.numero, each.id])).toEqual(
        before.props.lotes.map((each) => [each.numero, each.id]),
      );
      expect(after.props.lotesAlterados).toBe(false);
    });

    it("stores the motivo and the description of the alteração on its anúncio, never on the original", () => {
      // state verification
      const [first, second] = opened(original).applyAnuncio(alteracao, context).props.anuncios;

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
      const once = opened(original).applyAnuncio(alteracao, context);

      expect(once.applyAnuncio(alteracao, context)).toBe(once);
      expect(once.applyAnuncio(original, context)).toBe(once);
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
      const after = before.applyAnuncio(original, context);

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
      const after = before.applyAnuncio(parsedReal(realAnuncios.saneamentoAlterado), context);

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
      const concurso = opened(first).applyAnuncio(second, context).applyAnuncio(third, context);

      expect(numerosOf(concurso)).toEqual(["1001/2026", "2002/2026", "2003/2026"]);
      expect(currentOf(concurso)).toBe("2003/2026");
      expect(concurso.props.deadline).toEqual(new Date("2026-12-22T17:00:00Z"));
    });

    it("replaces nothing when an older alteração arrives after a newer one", () => {
      // state verification
      const concurso = opened(first).applyAnuncio(third, context).applyAnuncio(second, context);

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

      const after = before.applyAnuncio(
        alteredWith(
          lote({ numero: 2, obra: "Escola Sul revista", valorCents: 22_000_000 }),
          lote({ numero: 1, obra: "Escola Norte revista", valorCents: 11_000_000 }),
        ),
        context,
      );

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

      const after = before.applyAnuncio(
        alteredWith(...printed.map((numero) => lote({ numero }))),
        context,
      );

      expect(after.props.lotes.map((each) => each.numero)).toEqual(expected);
      expect(after.props.lotes.slice(0, 2).map((each) => each.id)).toEqual(
        before.props.lotes.map((each) => each.id),
      );
      expect(after.props.lotesAlterados).toBe(true);
    });

    it("keeps the last data of a lote the head lacks", () => {
      // state verification
      const after = opened(first).applyAnuncio(alteredWith(lote({ numero: 1 })), context);

      expect(after.props.lotes[1]).toMatchObject({ numero: 2, obra: "Escola Sul" });
    });

    it("keeps «lotes alterados» once set, even when a later anúncio prints the same numbers", () => {
      // state verification
      const flagged = opened(first).applyAnuncio(alteredWith(lote({ numero: 1 })), context);

      const third = empreitada("2003/2026", {
        alters: { identificacao: "419902002", numero: "2002/2026", publicationDate: "2026-12-02" },
        lotes: [lote({ numero: 1 }), lote({ numero: 2 })],
      });

      expect(flagged.applyAnuncio(third, context).props.lotesAlterados).toBe(true);
    });

    it("recomputes the categoria of the CPV of a matched lote", () => {
      // state verification
      const after = opened(first).applyAnuncio(
        alteredWith(lote({ numero: 1, cpv: "45000000" }), lote({ numero: 2 })),
        context,
      );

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
        const concurso = opened(first).applyAnuncio(cancelling(motivo), context);

        expect(concurso.props.intencaoCancelamento).toBe(true);
        expect(concurso.props.lotesAlterados).toBe(false);
      },
    );

    it("is not set by another motivo, and stays once set", () => {
      // state verification
      const other = opened(first).applyAnuncio(cancelling("Prorrogação do prazo"), context);
      const set = opened(first).applyAnuncio(cancelling("Intenção de cancelamento"), context);

      const later = empreitada("2003/2026", {
        alters: { identificacao: "419902002", numero: "2002/2026", publicationDate: "2026-12-02" },
        motivo: "Prorrogação do prazo",
      });

      expect(other.props.intencaoCancelamento).toBe(false);
      expect(set.applyAnuncio(later, context).props.intencaoCancelamento).toBe(true);
    });
  });
});
