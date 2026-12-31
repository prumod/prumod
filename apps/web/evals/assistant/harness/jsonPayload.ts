import { z } from "zod";
import type { ActionInputPayload, ActionInputValue } from "../../../src/shared/actions/actions.js";

export const jsonValueSchema: z.ZodType<ActionInputValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

export const jsonPayloadSchema: z.ZodType<ActionInputPayload> = z.record(
  z.string(),
  jsonValueSchema,
);

export function jsonPayloadOf<Value extends object>(value: Value): ActionInputPayload {
  return jsonPayloadSchema.parse(JSON.parse(JSON.stringify(value)));
}
