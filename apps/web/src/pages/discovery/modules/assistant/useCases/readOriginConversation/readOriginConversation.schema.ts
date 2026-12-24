import { z } from "zod";

export const readOriginConversationInputSchema = z.object({ conversationId: z.guid() }).strict();

export type ReadOriginConversationInputDto = z.infer<typeof readOriginConversationInputSchema>;
