import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";

export const collectionTables = [
  "entidade_adjudicante",
  "entidade_designacao",
  "concurso",
  "anuncio",
  "lote",
  "recolha",
  "recolha_item",
] as const;

export type CollectionTable = (typeof collectionTables)[number];

export const dumpFileName = "collection.dump";
export const manifestFileName = "manifest.json";

export const manifestSchema = z.object({
  date: z.iso.date(),
  lastMigration: z.string().regex(/^\d{14}_.+$/),
  rowCounts: z.record(z.enum(collectionTables), z.number().int().nonnegative()),
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
});

export type Manifest = z.infer<typeof manifestSchema>;

export type RowCounts = Manifest["rowCounts"];

export function parseManifest(json: string): Manifest {
  return manifestSchema.parse(JSON.parse(json));
}

export function countsDropped(previous: RowCounts, current: RowCounts): CollectionTable[] {
  return collectionTables.filter((table) => current[table] < previous[table]);
}

export async function sha256Of(file: string): Promise<string> {
  return createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
}
