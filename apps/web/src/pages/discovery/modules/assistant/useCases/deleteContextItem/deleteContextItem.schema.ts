import { z } from "zod";

/** Input of the person's delete of an unsent item: its id. */
export const deleteContextItemInputSchema = z.object({ id: z.uuid() }).strict();

export type DeleteContextItemInputDto = z.infer<typeof deleteContextItemInputSchema>;
