/** The shape of `caop2025.json`, which `scripts/importCaop.ts` writes. */
export type CaopData = {
  /** The CAOP edition the data comes from, for example «CAOP2025». */
  edition: string;
  attribution: Attribution;
  /** The files the data was read from, with the checksum that the import verified. */
  sources: { url: string; sha256: string }[];
  /** Continente's 18 distritos, then the two autonomous regions as one node each. */
  distritos: { code: string; name: string }[];
  concelhos: {
    code: string;
    name: string;
    distrito: string;
    latitude: number;
    longitude: number;
  }[];
  freguesias: {
    code: string;
    name: string;
    concelho: string;
    latitude: number;
    longitude: number;
  }[];
};

/** The notice that DGT's CC BY 4.0 licence requires wherever the data or work derived from it is shown. */
export type Attribution = {
  /** The short credit line to print, for example under a map. */
  text: string;
  licence: string;
  licenceUrl: string;
  /** The data's author and title. */
  source: string;
  sourceUrl: string;
  /** The changes Prumod made to the data, as the licence asks to say. */
  changes: string;
};
