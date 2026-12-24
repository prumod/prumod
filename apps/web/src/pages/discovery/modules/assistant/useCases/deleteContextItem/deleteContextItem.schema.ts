import { z } from "zod";

export const deleteContextItemInputSchema = z.object({ id: z.uuid() }).strict();

export type DeleteContextItemInputDto = z.infer<typeof deleteContextItemInputSchema>;
