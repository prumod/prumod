import { expect } from "vitest";
import { z } from "zod";
import { collectionFailureReasons } from "../../src/modules/recolha/recolha";

const alertSchema = z
  .object({
    event: z.literal("collection_failed"),
    reason: z.enum(collectionFailureReasons),
    errorClass: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/)
      .optional(),
    sqlState: z
      .string()
      .regex(/^[0-9A-Z]{5}$/)
      .optional(),
  })
  .strict();

export function expectContentFreeAlert(log: readonly string[]) {
  const line = log.at(-1);

  expect(line).toBeDefined();
  alertSchema.parse(JSON.parse(line!));
  expect(line).not.toMatch(/28442|Oliveira|Escola|Reabilita|insert|https?:/i);
}
