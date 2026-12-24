import { z } from "zod";

export const placeIdSchema = z.string().regex(/^[A-Za-z0-9:]{1,24}$/);
