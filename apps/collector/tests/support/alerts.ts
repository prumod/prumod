import { expect } from "vitest";
import { z } from "zod";
import { collectionFailureReasons } from "../../src/modules/recolha/recolha";

// Only the event name and a reason from the closed list: `strict` rejects any other key.
const alertSchema = z
  .object({ event: z.literal("collection_failed"), reason: z.enum(collectionFailureReasons) })
  .strict();

/** The last logged line is a `collection_failed` event that carries no anúncio content. */
export function expectContentFreeAlert(log: readonly string[]) {
  const line = log.at(-1);

  expect(line).toBeDefined();
  alertSchema.parse(JSON.parse(line!));
  expect(line).not.toMatch(/28442|Oliveira|Escola|https?:/);
}
