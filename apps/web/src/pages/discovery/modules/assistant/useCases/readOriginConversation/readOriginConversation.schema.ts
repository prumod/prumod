import { z } from "zod";

/**
 * The conversation to read through the origin. It becomes a path segment, so it must be a UUID's
 * shape (the origin's route accepts no other); `guid` takes any version.
 */
export const readOriginConversationInputSchema = z.object({ conversationId: z.guid() }).strict();

export type ReadOriginConversationInputDto = z.infer<typeof readOriginConversationInputSchema>;
