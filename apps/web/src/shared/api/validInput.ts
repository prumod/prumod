import type { z } from "zod";
import { HttpStatus } from "./httpStatus.js";

/**
 * The validator of a server function whose input the page always sends well formed: anything else is
 * refused with 400. A schema given to Start directly throws a plain error, which is not a refusal.
 */
export function validInput<Schema extends z.ZodType>(schema: Schema) {
  return (raw: z.input<Schema>): z.output<Schema> => {
    const parsed = schema.safeParse(raw);

    if (!parsed.success)
      throw Response.json(
        { error: "O pedido é inválido." },
        { status: HttpStatus.BadRequest, headers: { "Cache-Control": "no-store" } },
      );

    return parsed.data;
  };
}
