import { z } from "zod";

export const assistantModeSchema = z.enum(["confirm", "off"]);

export type AssistantMode = z.infer<typeof assistantModeSchema>;

export const DEFAULT_ASSISTANT_MODE: AssistantMode = "confirm";

export const assistantModeLabels = {
  confirm: "Confirmar",
  off: "Desligado",
} as const satisfies Record<AssistantMode, string>;
