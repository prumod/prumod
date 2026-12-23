import { findSubcategoria } from "@prumod/shared/categorias";
import { z } from "zod";

const alvaraEntrySchema = z
  .object({
    subcategoria: z
      .string()
      .refine((value) => findSubcategoria(value) !== undefined, "Subcategoria inválida."),
    classe: z.number().int().min(1).max(9),
  })
  .strict();

const alvaraListSchema = z.array(alvaraEntrySchema).refine((entries) => {
  const seen = new Set<string>();

  for (const entry of entries) {
    if (seen.has(entry.subcategoria)) return false;

    seen.add(entry.subcategoria);
  }

  return true;
}, "O alvará tem subcategorias repetidas.");

/**
 * Input of `updateCompanyProfile` (PRD story 3, design «Action catalogue»):
 * editable profile fields only; the installation's location is never accepted.
 */
export const updateCompanyProfileInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    morada: z.string().trim().min(1).max(500).optional(),
    radiusKm: z.number().int().min(1).max(200).optional(),
    alvara: alvaraListSchema.optional(),
  })
  .strict();

export type UpdateCompanyProfileInputDto = z.infer<typeof updateCompanyProfileInputSchema>;

/**
 * What the profile page sends. The page edits the alvará as a whole and may have been open for a
 * while, so it sends the alvará it showed next to the new one: the difference is the person's edit.
 */
export const companyProfileFormSchema = updateCompanyProfileInputSchema.extend({
  alvara: z.object({ before: alvaraListSchema, after: alvaraListSchema }).strict().optional(),
});

export type CompanyProfileFormInputDto = z.infer<typeof companyProfileFormSchema>;
