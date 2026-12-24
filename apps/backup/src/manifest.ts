import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";

/**
 * The seven public collection tables. Nothing deletes their rows, so a count that falls below the
 * previous backup's is a fault. The other tables may shrink: a session ends, a person deletes a comment.
 */
export const collectionTables = [
  "public.entidade_adjudicante",
  "public.entidade_designacao",
  "public.concurso",
  "public.anuncio",
  "public.lote",
  "public.recolha",
  "public.recolha_item",
] as const;

export const dumpFileName = "database.dump";
export const manifestFileName = "manifest.json";

export const manifestSchema = z.object({
  date: z.iso.date(),
  /** The rows of every table in the dump, by `schema.table`. */
  rowCounts: z
    .record(z.string(), z.number().int().nonnegative())
    .refine((counts) => collectionTables.every((table) => counts[table] !== undefined), {
      message: "A collection table has no row count.",
    }),
  /** SHA-256 of database.dump, before its encryption, in hexadecimal. */
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
});

export type Manifest = z.infer<typeof manifestSchema>;

export type RowCounts = Manifest["rowCounts"];

/** Parses a manifest.json's text. Throws a ZodError when it is not a manifest. */
export function parseManifest(json: string): Manifest {
  return manifestSchema.parse(JSON.parse(json));
}

/** The collection tables whose row count is lower in `current` than in `previous`. */
export function countsDropped(previous: RowCounts, current: RowCounts): string[] {
  return collectionTables.filter((table) => (current[table] ?? 0) < (previous[table] ?? 0));
}

/** The tables whose row count is not the same in both, including a table that only one of them has. */
export function countsDiffering(expected: RowCounts, actual: RowCounts): string[] {
  return [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .filter((table) => expected[table] !== actual[table])
    .sort();
}

export async function sha256Of(file: string): Promise<string> {
  return createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
}
