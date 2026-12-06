import { z } from "zod";
import { assistantModeSchema } from "../../domain/assistantMode.js";

/** Input of `SetAssistantModeUseCase` and `setAssistantMode.controller.ts`. */
export const setAssistantModeInputSchema = z.object({ mode: assistantModeSchema }).strict();

export type SetAssistantModeInputDto = z.infer<typeof setAssistantModeInputSchema>;
