import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";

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
  rowCounts: z
    .record(z.string(), z.number().int().nonnegative())
    .refine((counts) => collectionTables.every((table) => counts[table] !== undefined), {
      message: "A collection table has no row count.",
    }),
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
});

export type Manifest = z.infer<typeof manifestSchema>;

export type RowCounts = Manifest["rowCounts"];

export function parseManifest(json: string): Manifest {
  return manifestSchema.parse(JSON.parse(json));
}

export function countsDropped(previous: RowCounts, current: RowCounts): string[] {
  return collectionTables.filter((table) => (current[table] ?? 0) < (previous[table] ?? 0));
}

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
