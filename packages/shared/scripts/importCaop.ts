// Rebuilds src/places/internal/caop2025.json and src/places/internal/caop2025.topo.json from DGT's
// CAOP2025 downloads.
//
//   bun run import:caop        (from the repository root; runs `node scripts/importCaop.ts` here)
//
// It downloads the three zips into packages/shared/.cache/caop2025 (about 140 MB, kept for the
// next run), refuses any zip whose SHA-256 differs from sources.ts, reads the GeoPackages, and
// writes the catalogue and the simplified outline of every concelho. The output is the same on
// every run for the same files. See README.md.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { z } from "zod";
import { buildCatalogueData, serializeCatalogueData } from "./caop/catalogueData.ts";
import type {
  RawCaop,
  RawConcelho,
  RawDistrito,
  RawFreguesia,
  RegionCode,
} from "./caop/catalogueData.ts";
import { parseGeoPackageGeometry, representativePoint, toWgs84 } from "./caop/geometry.ts";
import type { Anchor, MultiPolygon } from "./caop/geometry.ts";
import { outlineOf, serializeOutline } from "./caop/outline.ts";
import type { ConcelhoOutline } from "./caop/outline.ts";
import { caopDownloads } from "./caop/sources.ts";
import type { CaopLayer } from "./caop/sources.ts";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const cacheDirectory = `${packageRoot}.cache/caop2025`;
const outputPath = `${packageRoot}src/places/internal/caop2025.json`;
const outlinePath = `${packageRoot}src/places/internal/caop2025.topo.json`;

const regionNuts1 = {
  RAA: "Região Autónoma dos Açores",
  RAM: "Região Autónoma da Madeira",
} satisfies Record<RegionCode, string>;

/** One zip, body included. */
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

async function downloadChecked(url: string, sha256: string): Promise<Buffer> {
  const path = `${cacheDirectory}/${url.slice(url.lastIndexOf("/") + 1)}`;

  if (!existsSync(path)) {
    console.log(`Downloading ${url}`);

    const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });

    if (!response.ok) throw new Error(`${url} answered ${response.status}.`);

    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }

  const bytes = readFileSync(path);
  const actual = createHash("sha256").update(bytes).digest("hex");

  if (actual !== sha256) {
    throw new Error(
      `${url} has SHA-256 ${actual}, not the ${sha256} that scripts/caop/sources.ts pins. ` +
        `DGT may have republished the edition: review the change, then update the pin. ` +
        `Delete ${path} to download it again.`,
    );
  }

  return bytes;
}

function extractGeoPackage(zip: Buffer, layer: CaopLayer): string {
  const path = `${cacheDirectory}/${layer.gpkg}`;
  const files = unzipSync(zip, { filter: (file) => file.name === layer.gpkg });
  const bytes = files[layer.gpkg];

  if (bytes === undefined) throw new Error(`The zip holds no ${layer.gpkg}.`);

  writeFileSync(path, bytes);

  return path;
}

/** A freguesia's parts compete for its point only within this reach of its concelho's point. */
const ANCHOR_REACH_METRES = 100_000;

const geometryColumn = z.instanceof(Uint8Array);

const distritoRows = z.array(z.object({ dt: z.string(), distrito: z.string() }));

const concelhoRows = z.array(
  z.object({ dtmn: z.string(), municipio: z.string(), nuts1: z.string(), geom: geometryColumn }),
);

const freguesiaRows = z.array(
  z.object({ dtmnfr: z.string(), freguesia: z.string(), nuts1: z.string(), geom: geometryColumn }),
);

const projectionRows = z.array(z.object({ srs_id: z.number() }));

/**
 * The representative point of a geometry: in the file's own projection, to anchor the places
 * inside it, and as WGS84 latitude and longitude, for the catalogue.
 */
function pointOf(geom: Uint8Array, epsg: number, anchor?: Anchor) {
  const projected = representativePoint(parseGeoPackageGeometry(geom), anchor);
  const [longitude, latitude] = toWgs84(epsg, projected[0], projected[1]);

  return { projected, latitude, longitude };
}

/** The polygons of a projected geometry, in WGS84, the way GeoJSON stores a MultiPolygon. */
function polygonsOf(polygons: MultiPolygon, epsg: number): ConcelhoOutline["coordinates"] {
  return polygons.map((polygon) =>
    polygon.map((ring) => ring.map(([x, y]) => toWgs84(epsg, x, y))),
  );
}

function readLayer(path: string, layer: CaopLayer, raw: RawCaop, outlines: ConcelhoOutline[]) {
  const database = new DatabaseSync(path, { readOnly: true });
  const prefix = layer.tablePrefix;
  const rows = (sql: string) => database.prepare(sql).all();

  const projection = projectionRows
    .parse(
      rows(`select srs_id from gpkg_geometry_columns where table_name = '${prefix}_municipios'`),
    )
    .at(0);

  if (projection === undefined) throw new Error(`${layer.gpkg}: ${prefix}_municipios has no SRS.`);

  const epsg = projection.srs_id;

  const checkRegion = (nuts1: string) => {
    if (layer.region !== null && nuts1 !== regionNuts1[layer.region]) {
      throw new Error(`${layer.gpkg}: expected ${regionNuts1[layer.region]}, found ${nuts1}.`);
    }
  };

  if (layer.region === null) {
    for (const row of distritoRows.parse(rows(`select dt, distrito from ${prefix}_distritos`))) {
      const distrito: RawDistrito = { code: row.dt, name: row.distrito };

      raw.distritos.push(distrito);
    }
  }

  const concelhoPoints = new Map<string, [number, number]>();

  for (const row of concelhoRows.parse(
    rows(`select dtmn, municipio, nuts1, geom from ${prefix}_municipios`),
  )) {
    checkRegion(row.nuts1);

    const { projected, latitude, longitude } = pointOf(row.geom, epsg);

    outlines.push({
      code: row.dtmn,
      distrito: layer.region ?? row.dtmn.slice(0, 2),
      coordinates: polygonsOf(parseGeoPackageGeometry(row.geom), epsg),
    });

    const concelho: RawConcelho = {
      code: row.dtmn,
      name: row.municipio,
      region: layer.region,
      latitude,
      longitude,
    };

    concelhoPoints.set(concelho.code, projected);
    raw.concelhos.push(concelho);
  }

  for (const row of freguesiaRows.parse(
    rows(`select dtmnfr, freguesia, nuts1, geom from ${prefix}_freguesias`),
  )) {
    checkRegion(row.nuts1);

    const concelhoPoint = concelhoPoints.get(row.dtmnfr.slice(0, 4));

    if (concelhoPoint === undefined) {
      throw new Error(`${layer.gpkg}: the freguesia ${row.dtmnfr} is in no concelho of the file.`);
    }

    const { latitude, longitude } = pointOf(row.geom, epsg, {
      x: concelhoPoint[0],
      y: concelhoPoint[1],
      withinMetres: ANCHOR_REACH_METRES,
    });

    const freguesia: RawFreguesia = {
      code: row.dtmnfr,
      name: row.freguesia,
      latitude,
      longitude,
    };

    raw.freguesias.push(freguesia);
  }

  database.close();
}

async function main() {
  mkdirSync(cacheDirectory, { recursive: true });

  const raw: RawCaop = { distritos: [], concelhos: [], freguesias: [] };
  const outlines: ConcelhoOutline[] = [];

  for (const download of caopDownloads) {
    const zip = await downloadChecked(download.url, download.sha256);

    for (const layer of download.layers) {
      console.log(`Reading ${layer.gpkg}`);
      readLayer(extractGeoPackage(zip, layer), layer, raw, outlines);
    }
  }

  const data = buildCatalogueData(
    raw,
    caopDownloads.map((download) => ({ url: download.url, sha256: download.sha256 })),
  );

  writeFileSync(outputPath, serializeCatalogueData(data));
  console.log(
    `Wrote ${data.distritos.length} distritos, ${data.concelhos.length} concelhos and ` +
      `${data.freguesias.length} freguesias to ${outputPath}`,
  );

  writeFileSync(outlinePath, serializeOutline(outlineOf(outlines)));
  console.log(`Wrote the outline of ${outlines.length} concelhos to ${outlinePath}`);
}

await main();
