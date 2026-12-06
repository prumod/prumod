import { z } from "zod";

/**
 * What the assistant does when it wants to change data (PRD story 45): «Confirmar» asks the person
 * first, «Desligado» never changes data. Actions on what the page shows are not affected.
 */
export const assistantModeSchema = z.enum(["confirm", "off"]);

export type AssistantMode = z.infer<typeof assistantModeSchema>;

/** The mode of a person who never chose one. */
export const DEFAULT_ASSISTANT_MODE: AssistantMode = "confirm";

/** The mode as the person reads it in «Opções». */
export const assistantModeLabels = {
  confirm: "Confirmar",
  off: "Desligado",
} as const satisfies Record<AssistantMode, string>;
