import type { CaopData } from "../../src/places/internal/caopData.ts";

/** The two autonomous regions. CAOP codes their places by island; the catalogue keeps one distrito-level node per region. */
export const regionCodes = ["RAA", "RAM"] as const;

export type RegionCode = (typeof regionCodes)[number];

const regionNames = {
  RAA: "Região Autónoma dos Açores",
  RAM: "Região Autónoma da Madeira",
} satisfies Record<RegionCode, string>;

export type RawDistrito = {
  code: string;
  name: string;
};

export type RawConcelho = {
  code: string;
  name: string;
  /** The region whose file the concelho comes from; null for Continente, whose distrito is the code's first 2 digits. */
  region: RegionCode | null;
  latitude: number;
  longitude: number;
};

export type RawFreguesia = {
  code: string;
  name: string;
  latitude: number;
  longitude: number;
};

/** What the importer reads from the CAOP2025 files, before it decides the tree. */
export type RawCaop = {
  /** The distritos of Continente only. */
  distritos: RawDistrito[];
  concelhos: RawConcelho[];
  freguesias: RawFreguesia[];
};

const attribution: CaopData["attribution"] = {
  text: "© DGT, CAOP2025 (CC BY 4.0)",
  licence: "CC BY 4.0",
  licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
  source: "Direção-Geral do Território (DGT), Carta Administrativa Oficial de Portugal (CAOP) 2025",
  sourceUrl: "https://www.dgterritorio.gov.pt/cartografia/cartografia-tematica/caop",
  changes:
    "Prumod keeps the codes and names of distritos, concelhos and freguesias as CAOP2025 publishes them. It computes one representative point per concelho and freguesia from the official polygons (the pole of inaccessibility of the largest part, in WGS84) and groups the islands of each autonomous region under one distrito-level node.",
};

/** Digits of precision of a point: 5 decimal degrees is about a metre. */
const COORDINATE_DECIMALS = 5;

function round(degrees: number): number {
  return Number(degrees.toFixed(COORDINATE_DECIMALS));
}

function byCode(left: { code: string }, right: { code: string }): number {
  return left.code < right.code ? -1 : left.code > right.code ? 1 : 0;
}

function refuseDuplicates(kind: string, codes: readonly string[]) {
  const seen = new Set<string>();

  for (const code of codes) {
    if (seen.has(code)) throw new Error(`CAOP lists the ${kind} code ${code} twice.`);

    seen.add(code);
  }
}

/**
 * Builds the catalogue data from what the importer read: each Continente concelho goes under
 * the distrito its code starts with, each concelho of an autonomous region under that region's
 * single node (R1 of the Now technical design), and each freguesia under the concelho its code
 * starts with. Sorting by code makes the output the same for the same input.
 */
export function buildCatalogueData(raw: RawCaop, sources: CaopData["sources"]): CaopData {
  refuseDuplicates(
    "distrito",
    raw.distritos.map((distrito) => distrito.code),
  );
  refuseDuplicates(
    "concelho",
    raw.concelhos.map((concelho) => concelho.code),
  );
  refuseDuplicates(
    "freguesia",
    raw.freguesias.map((freguesia) => freguesia.code),
  );

  const continente = [...raw.distritos].sort(byCode);
  const distritoCodes = new Set(continente.map((distrito) => distrito.code));

  const concelhos = [...raw.concelhos].sort(byCode).map((concelho) => {
    const distrito = concelho.region ?? concelho.code.slice(0, 2);

    if (concelho.region === null && !distritoCodes.has(distrito)) {
      throw new Error(`The concelho ${concelho.code} (${concelho.name}) is in no listed distrito.`);
    }

    return {
      code: concelho.code,
      name: concelho.name,
      distrito,
      latitude: round(concelho.latitude),
      longitude: round(concelho.longitude),
    };
  });

  const concelhoCodes = new Set(concelhos.map((concelho) => concelho.code));

  const freguesias = [...raw.freguesias].sort(byCode).map((freguesia) => {
    const concelho = freguesia.code.slice(0, 4);

    if (!concelhoCodes.has(concelho)) {
      throw new Error(
        `The freguesia ${freguesia.code} (${freguesia.name}) is in no listed concelho.`,
      );
    }

    return {
      code: freguesia.code,
      name: freguesia.name,
      concelho,
      latitude: round(freguesia.latitude),
      longitude: round(freguesia.longitude),
    };
  });

  return {
    edition: "CAOP2025",
    attribution,
    sources,
    distritos: [...continente, ...regionCodes.map((code) => ({ code, name: regionNames[code] }))],
    concelhos,
    freguesias,
  };
}

/** One place per line, so that a change to one place is a one-line diff. The file ends with a newline. */
export function serializeCatalogueData(data: CaopData): string {
  const lines = (entries: readonly unknown[]) =>
    entries.map((entry) => `    ${JSON.stringify(entry)}`).join(",\n");

  return `{
  "edition": ${JSON.stringify(data.edition)},
  "attribution": ${JSON.stringify(data.attribution, null, 2).replaceAll("\n", "\n  ")},
  "sources": [
${lines(data.sources)}
  ],
  "distritos": [
${lines(data.distritos)}
  ],
  "concelhos": [
${lines(data.concelhos)}
  ],
  "freguesias": [
${lines(data.freguesias)}
  ]
}
`;
}
