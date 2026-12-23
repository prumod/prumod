import type { RegionCode } from "./catalogueData.ts";

export type CaopLayer = {
  gpkg: string;
  tablePrefix: string;
  region: RegionCode | null;
};

export type CaopDownload = {
  url: string;
  sha256: string;
  layers: CaopLayer[];
};

export const caopDownloads: readonly CaopDownload[] = [
  {
    url: "https://geo2.dgterritorio.gov.pt/caop/CAOP_Continente_2025-gpkg.zip",
    sha256: "87cd67f4b1fbadf23d9324e6fb231ff05531e4db347af36ccc7c6cbabe3ecd1d",
    layers: [{ gpkg: "Continente_CAOP2025.gpkg", tablePrefix: "cont", region: null }],
  },
  {
    url: "https://geo2.dgterritorio.gov.pt/caop/CAOP_RAA_2025-gpkg.zip",
    sha256: "b0e3b4fe5544647eb4593e0222c6430fae7e50c97f953d8ceae10707c4df9dcf",
    layers: [
      {
        gpkg: "ArqAcores_GCentral_GOriental_CAOP2025.gpkg",
        tablePrefix: "raa_cen_ori",
        region: "RAA",
      },
      { gpkg: "ArqAcores_GOcidental_CAOP2025.gpkg", tablePrefix: "raa_oci", region: "RAA" },
    ],
  },
  {
    url: "https://geo2.dgterritorio.gov.pt/caop/CAOP_RAM_2025-gpkg.zip",
    sha256: "ae568ca2006e91205601309ff46bc8ae0cc73236165f095f8aa99a5b9a17e5d6",
    layers: [{ gpkg: "ArqMadeira_CAOP2025.gpkg", tablePrefix: "ram", region: "RAM" }],
  },
];
