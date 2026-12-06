import { z } from "zod";

/**
 * A place id that comes from outside: a CAOP code, «pais:todo» or a special leaf's «:todo» /
 * «:porIdentificar» id. The bound keeps a crafted input from costing the Worker CPU; a well-formed
 * id that the catalogue or the radius does not have is the caller's to refuse or drop.
 */
export const placeIdSchema = z.string().regex(/^[A-Za-z0-9:]{1,24}$/);
