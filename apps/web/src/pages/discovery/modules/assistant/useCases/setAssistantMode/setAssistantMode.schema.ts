import { z } from "zod";
import { assistantModeSchema } from "../../domain/assistantMode.js";

export const setAssistantModeInputSchema = z.object({ mode: assistantModeSchema }).strict();

export type SetAssistantModeInputDto = z.infer<typeof setAssistantModeInputSchema>;
