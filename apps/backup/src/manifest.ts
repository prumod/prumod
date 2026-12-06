import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";

/** The seven public collection tables the backup dumps (design «Data model», Backup). */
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
  /** The newest migration folder of the checked-out history, such as `20261206063757_lote_categoria_manual`. */
  lastMigration: z.string().regex(/^\d{14}_.+$/),
  rowCounts: z.record(z.enum(collectionTables), z.number().int().nonnegative()),
  /** SHA-256 of collection.dump, in hexadecimal. */
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
});

export type Manifest = z.infer<typeof manifestSchema>;

export type RowCounts = Manifest["rowCounts"];

/** Parses a manifest.json's text. Throws a ZodError when it is not a manifest. */
export function parseManifest(json: string): Manifest {
  return manifestSchema.parse(JSON.parse(json));
}

/** The tables whose row count is lower in `current` than in `previous`. */
export function countsDropped(previous: RowCounts, current: RowCounts): CollectionTable[] {
  return collectionTables.filter((table) => current[table] < previous[table]);
}

export async function sha256Of(file: string): Promise<string> {
  return createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
}
