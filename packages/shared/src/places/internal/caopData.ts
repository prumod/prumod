export type CaopData = {
  edition: string;
  attribution: Attribution;
  sources: { url: string; sha256: string }[];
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

export type Attribution = {
  text: string;
  licence: string;
  licenceUrl: string;
  source: string;
  sourceUrl: string;
  changes: string;
};
