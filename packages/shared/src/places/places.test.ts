import { describe, expect, it } from "vitest";
import { PlaceCatalogue } from "./places";
import type { Place, PlaceId, Point } from "./places";

const catalogue = PlaceCatalogue.caop2025();

function place(id: PlaceId): Place {
  const found = catalogue.get(id);

  if (found === undefined) throw new Error(`Expected the catalogue to know ${id}`);

  return found;
}

function point(id: PlaceId): Point {
  const found = catalogue.pointOf(id);

  if (found === undefined) throw new Error(`Expected ${id} to have a point`);

  return found;
}

function ids(places: readonly Place[]): PlaceId[] {
  return places.map((each) => each.id);
}

function near(actual: Point, expected: Point, degrees: number) {
  expect(Math.abs(actual.latitude - expected.latitude)).toBeLessThan(degrees);
  expect(Math.abs(actual.longitude - expected.longitude)).toBeLessThan(degrees);
}

const continente = { latitude: [36.9, 42.2], longitude: [-9.6, -6.1] } as const;
const acores = { latitude: [36.9, 39.8], longitude: [-31.4, -24.9] } as const;
const madeira = { latitude: [32.3, 33.2], longitude: [-17.3, -16.2] } as const;

type Box = { latitude: readonly [number, number]; longitude: readonly [number, number] };

function inside(box: Box, found: Point) {
  expect(found.latitude).toBeGreaterThan(box.latitude[0]);
  expect(found.latitude).toBeLessThan(box.latitude[1]);
  expect(found.longitude).toBeGreaterThan(box.longitude[0]);
  expect(found.longitude).toBeLessThan(box.longitude[1]);
}

describe("the CAOP2025 catalogue", () => {
  it("has «Todo o país» first and then 20 distritos: the 18 of Continente and the 2 autonomous regions", () => {
    const roots = catalogue.roots();

    expect(roots).toHaveLength(21);
    expect(roots[0]).toEqual({
      id: "pais:todo",
      kind: "todoPais",
      name: "Todo o país",
      parent: null,
    });
    expect(roots.slice(1).every((root) => root.kind === "distrito")).toBe(true);
    expect(ids(roots.slice(1, 19))).toEqual(
      Array.from({ length: 18 }, (_, index) => String(index + 1).padStart(2, "0")),
    );
    expect(ids(roots.slice(19))).toEqual(["RAA", "RAM"]);
  });

  it("holds the 308 concelhos and 3259 freguesias that CAOP2025 lists", () => {
    const concelhos = catalogue
      .roots()
      .flatMap((root) => catalogue.childrenOf(root.id))
      .filter((child) => child.kind === "concelho");

    const freguesias = concelhos
      .flatMap((concelho) => catalogue.childrenOf(concelho.id))
      .filter((child) => child.kind === "freguesia");

    expect(concelhos).toHaveLength(308);
    expect(freguesias).toHaveLength(3259);
    expect(new Set(ids([...concelhos, ...freguesias])).size).toBe(308 + 3259);
  });

  it("gives each place the CAOP code as its id: 2 digits for a distrito, 4 for a concelho, 6 for a freguesia", () => {
    expect(place("11")).toMatchObject({ kind: "distrito", name: "Lisboa", parent: null });
    expect(place("1106")).toMatchObject({ kind: "concelho", name: "Lisboa", parent: "11" });
    expect(place("010103")).toMatchObject({
      kind: "freguesia",
      name: "Aguada de Cima",
      parent: "0101",
    });
    expect(catalogue.get("9999")).toBeUndefined();
    expect(catalogue.get("")).toBeUndefined();
  });

  it("carries the DGT CC BY 4.0 notice with the data", () => {
    expect(catalogue.attribution.text).toBe("© DGT, CAOP2025 (CC BY 4.0)");
    expect(catalogue.attribution.licence).toBe("CC BY 4.0");
    expect(catalogue.attribution.licenceUrl).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(catalogue.attribution.source).toContain("Direção-Geral do Território");
  });
});

describe("looking a place up by the name an anúncio prints", () => {
  it("finds a distrito by name, ignoring case and accents", () => {
    expect(catalogue.findDistrito("Lisboa")?.id).toBe("11");
    expect(catalogue.findDistrito("LISBOA")?.id).toBe("11");
    expect(catalogue.findDistrito("évora")?.id).toBe("07");
    expect(catalogue.findDistrito("Evora")?.id).toBe("07");
    expect(catalogue.findDistrito("  Castelo   Branco ")?.id).toBe("05");
    expect(catalogue.findDistrito("Bragança")?.id).toBe("04");
    expect(catalogue.findDistrito("Atlântida")).toBeUndefined();
  });

  it("finds a concelho inside its distrito, so a name that repeats still finds one concelho", () => {
    const faro = catalogue.findDistrito("Faro")?.id ?? "";
    const acores = catalogue.findDistrito("Região Autónoma dos Açores")?.id ?? "";

    expect(catalogue.findConcelho(faro, "Lagoa")?.id).toBe("0806");
    expect(catalogue.findConcelho(acores, "Lagoa")?.id).toBe("4201");
    expect(catalogue.findConcelho("11", "Lagoa")).toBeUndefined();
    expect(catalogue.findConcelho("01", "albergaria-a-velha")?.id).toBe("0102");
    expect(catalogue.findConcelho("01", "ÁGUEDA")?.id).toBe("0101");
  });

  it("finds a freguesia inside its concelho, ignoring the «Freguesia de» and «União das Freguesias de» prefixes", () => {
    expect(catalogue.findFreguesia("0101", "Aguada de Cima")?.id).toBe("010103");
    expect(catalogue.findFreguesia("0101", "Freguesia de Aguada de Cima")?.id).toBe("010103");
    expect(
      catalogue.findFreguesia("0101", "União das Freguesias de Recardães e Espinhel")?.id,
    ).toBe("010124");
    expect(catalogue.findFreguesia("0101", "Recardães e Espinhel")?.id).toBe("010124");
  });

  it("finds a freguesia written with the concelho as a « - concelho» suffix, and one that CAOP itself names with a hyphen", () => {
    expect(catalogue.findFreguesia("0101", "Fermentelos - Águeda")?.id).toBe("010109");

    const portoDeMos = catalogue.findConcelho("10", "Porto de Mós")?.id ?? "";

    const hyphenated = catalogue.findFreguesia(
      portoDeMos,
      "Porto de Mós - São João Baptista e São Pedro",
    );

    expect(hyphenated?.name).toBe("Porto de Mós - São João Baptista e São Pedro");
  });

  it("finds nothing for a freguesia or concelho that the parent does not hold", () => {
    expect(catalogue.findFreguesia("0101", "Marinha Grande")).toBeUndefined();
    expect(catalogue.findFreguesia("9999", "Aguada de Cima")).toBeUndefined();
    expect(catalogue.findConcelho("99", "Lisboa")).toBeUndefined();
  });

  it("returns the official CAOP name of what it finds", () => {
    expect(catalogue.findFreguesia("0101", "RECARDAES E ESPINHEL")?.name).toBe(
      "União das freguesias de Recardães e Espinhel",
    );
  });

  it("finds every place by its own name, within its parent", () => {
    for (const root of catalogue.roots()) {
      if (root.kind !== "distrito") continue;

      expect(catalogue.findDistrito(root.name)?.id).toBe(root.id);

      for (const concelho of catalogue.childrenOf(root.id)) {
        if (concelho.kind !== "concelho") continue;

        expect(catalogue.findConcelho(root.id, concelho.name)?.id).toBe(concelho.id);

        for (const freguesia of catalogue.childrenOf(concelho.id)) {
          if (freguesia.kind !== "freguesia") continue;

          expect(catalogue.findFreguesia(concelho.id, freguesia.name)?.id).toBe(freguesia.id);
        }
      }
    }
  });
});

describe("the special leaves", () => {
  it("puts «Todo o distrito» first under each distrito, before its concelhos", () => {
    const children = catalogue.childrenOf("11");

    expect(children[0]).toEqual({
      id: "11:todo",
      kind: "todoDistrito",
      name: "Todo o distrito",
      parent: "11",
    });
    expect(children.slice(1).every((child) => child.kind === "concelho")).toBe(true);
    expect(children).toHaveLength(17);
  });

  it("puts «Todo o concelho» and «Freguesia por identificar» first under each concelho, before its freguesias", () => {
    const children = catalogue.childrenOf("0101");

    expect(children[0]).toEqual({
      id: "0101:todo",
      kind: "todoConcelho",
      name: "Todo o concelho",
      parent: "0101",
    });
    expect(children[1]).toEqual({
      id: "0101:porIdentificar",
      kind: "freguesiaPorIdentificar",
      name: "Freguesia por identificar",
      parent: "0101",
    });
    expect(children.slice(2).every((child) => child.kind === "freguesia")).toBe(true);
  });

  it("knows each special leaf by its id", () => {
    expect(place("0101:todo").name).toBe("Todo o concelho");
    expect(place("0101:porIdentificar").name).toBe("Freguesia por identificar");
    expect(place("11:todo").name).toBe("Todo o distrito");
    expect(place("pais:todo").name).toBe("Todo o país");
    expect(catalogue.get("0000:todo")).toBeUndefined();
    expect(catalogue.get("00:todo")).toBeUndefined();
  });

  it("has no children under a leaf", () => {
    expect(catalogue.childrenOf("010103")).toEqual([]);
    expect(catalogue.childrenOf("0101:todo")).toEqual([]);
    expect(catalogue.childrenOf("11:todo")).toEqual([]);
    expect(catalogue.childrenOf("pais:todo")).toEqual([]);
    expect(catalogue.childrenOf("nowhere")).toEqual([]);
  });

  it("lists the parents of a place, nearest first", () => {
    expect(ids(catalogue.parentsOf("010103"))).toEqual(["0101", "01"]);
    expect(ids(catalogue.parentsOf("0101:todo"))).toEqual(["0101", "01"]);
    expect(ids(catalogue.parentsOf("0101:porIdentificar"))).toEqual(["0101", "01"]);
    expect(ids(catalogue.parentsOf("0101"))).toEqual(["01"]);
    expect(ids(catalogue.parentsOf("11:todo"))).toEqual(["11"]);
    expect(catalogue.parentsOf("01")).toEqual([]);
    expect(catalogue.parentsOf("pais:todo")).toEqual([]);
    expect(catalogue.parentsOf("nowhere")).toEqual([]);
  });
});

describe("the points", () => {
  it("gives a freguesia and a concelho one representative point each, in WGS84", () => {
    near(point("010103"), { latitude: 40.57, longitude: -8.43 }, 0.1);
    near(point("1106"), { latitude: 38.73, longitude: -9.15 }, 0.1);
  });

  it("gives «Todo o concelho» and «Freguesia por identificar» the point of their concelho", () => {
    expect(catalogue.pointOf("0101:todo")).toEqual(point("0101"));
    expect(catalogue.pointOf("0101:porIdentificar")).toEqual(point("0101"));
  });

  it("gives «Todo o distrito» and «Todo o país» no point, since they stand for no single place", () => {
    expect(catalogue.pointOf("11:todo")).toBeUndefined();
    expect(catalogue.pointOf("11")).toBeUndefined();
    expect(catalogue.pointOf("pais:todo")).toBeUndefined();
    expect(catalogue.pointOf("nowhere")).toBeUndefined();
  });

  it("lists every concelho and freguesia point of a distrito, 16 + 141 for Lisboa", () => {
    const points = catalogue.distritoPoints("11");

    expect(points).toHaveLength(16 + 141);
    expect(points).toContainEqual(point("1106"));
    expect(catalogue.distritoPoints("nowhere")).toEqual([]);
  });

  it("puts every point of Continente inside Continente", () => {
    for (const distrito of catalogue.roots()) {
      if (!/^\d{2}$/.test(distrito.id)) continue;

      for (const found of catalogue.distritoPoints(distrito.id)) inside(continente, found);
    }
  });
});

describe("the autonomous regions", () => {
  it("is one distrito node each, named as the anúncio writes it", () => {
    expect(place("RAA")).toEqual({
      id: "RAA",
      kind: "distrito",
      name: "Região Autónoma dos Açores",
      parent: null,
    });
    expect(place("RAM")).toEqual({
      id: "RAM",
      kind: "distrito",
      name: "Região Autónoma da Madeira",
      parent: null,
    });
    expect(catalogue.findDistrito("Região Autónoma dos Açores")?.id).toBe("RAA");
    expect(catalogue.findDistrito("região autonoma da madeira")?.id).toBe("RAM");
  });

  it("makes no node of an island: CAOP's island codes 31 to 32 and 41 to 49 are not places", () => {
    for (const island of ["31", "32", "41", "42", "43", "44", "45", "46", "47", "48", "49"]) {
      expect(catalogue.get(island)).toBeUndefined();
    }

    expect(catalogue.findDistrito("Ilha da Madeira")).toBeUndefined();
    expect(catalogue.findDistrito("Ilha de São Miguel")).toBeUndefined();
  });

  it("holds the 19 concelhos of the Açores, from both of CAOP's Açores files, and the 11 of the Madeira", () => {
    const acoresConcelhos = catalogue
      .childrenOf("RAA")
      .filter((child) => child.kind === "concelho");

    const madeiraConcelhos = catalogue
      .childrenOf("RAM")
      .filter((child) => child.kind === "concelho");

    expect(acoresConcelhos).toHaveLength(19);
    expect(madeiraConcelhos).toHaveLength(11);
    expect(catalogue.childrenOf("RAA")[0]?.id).toBe("RAA:todo");
    expect(catalogue.childrenOf("RAM")[0]?.id).toBe("RAM:todo");
    expect(place("4101")).toMatchObject({ name: "Vila do Porto", parent: "RAA" });
    expect(place("4801")).toMatchObject({ name: "Lajes das Flores", parent: "RAA" });
    expect(place("3103")).toMatchObject({ name: "Funchal", parent: "RAM" });
    expect(place("3201")).toMatchObject({ name: "Porto Santo", parent: "RAM" });
  });

  it("lists the parents of an island concelho and freguesia as the region alone", () => {
    expect(ids(catalogue.parentsOf("3103"))).toEqual(["RAM"]);

    const firstFreguesia = catalogue.childrenOf("3103").find((child) => child.kind === "freguesia");

    expect(ids(catalogue.parentsOf(firstFreguesia?.id ?? ""))).toEqual(["3103", "RAM"]);
  });

  it("gives «Todo o distrito» of a region every concelho and freguesia point of its islands", () => {
    expect(catalogue.distritoPoints("RAA")).toHaveLength(19 + 156);
    expect(catalogue.distritoPoints("RAM")).toHaveLength(11 + 54);
  });

  it("places island points on their islands, with the Madeira, central and western Açores each reprojected right", () => {
    near(point("3103"), { latitude: 32.67, longitude: -16.95 }, 0.15);
    near(point("4201"), { latitude: 37.75, longitude: -25.55 }, 0.2);
    near(point("4801"), { latitude: 39.38, longitude: -31.18 }, 0.2);

    for (const found of catalogue.distritoPoints("RAA")) inside(acores, found);

    for (const found of catalogue.distritoPoints("RAM")) inside(madeira, found);
  });
});

describe("the shared catalogue", () => {
  it("cannot be changed by a caller, since every consumer reads the same instance", () => {
    const lisboa = place("11");

    expect(Reflect.set(lisboa, "name", "changed")).toBe(false);
    expect(Reflect.set(point("1106"), "latitude", 0)).toBe(false);
    expect(Object.isFrozen(catalogue.roots())).toBe(true);
    expect(Object.isFrozen(catalogue.childrenOf(lisboa.id))).toBe(true);
    expect(Object.isFrozen(catalogue.distritoPoints(lisboa.id))).toBe(true);
    expect(catalogue.findDistrito("Lisboa")?.name).toBe("Lisboa");
  });
});
