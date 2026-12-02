import { expect } from "vitest";
import { z } from "zod";
import { collectionFailureReasons } from "../../src/modules/recolha/recolha";

// Only the event name, a reason from the closed list and, for an unexpected error, the error's
// class name and SQLSTATE: `strict` rejects any other key.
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

/** The last logged line is a `collection_failed` event that carries no anúncio content. */
export function expectContentFreeAlert(log: readonly string[]) {
  const line = log.at(-1);

  expect(line).toBeDefined();
  alertSchema.parse(JSON.parse(line!));
  expect(line).not.toMatch(/28442|Oliveira|Escola|Reabilita|insert|https?:/i);
}
