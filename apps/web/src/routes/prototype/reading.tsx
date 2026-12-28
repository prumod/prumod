import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ReadingPrototypePage } from "../../pages/discovery/readingPrototype.js";

export const Route = createFileRoute("/prototype/reading")({
  validateSearch: z.object({
    variant: z.enum(["atual", "A", "B", "C", "D", "E", "F", "G"]).optional(),
    data: z.enum(["worst"]).optional().catch(undefined),
  }),
  component: ReadingPrototypePage,
});
