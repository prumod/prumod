// JSON as the evaluation reads it from a file or a pipe: a value is parsed at the boundary, so the
// rest of the evaluation works with the action catalogue's own payload type.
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

/** A JSON object as a payload: the object is serialised and parsed back, so only JSON values remain. */
export function jsonPayloadOf<Value extends object>(value: Value): ActionInputPayload {
  return jsonPayloadSchema.parse(JSON.parse(JSON.stringify(value)));
}
