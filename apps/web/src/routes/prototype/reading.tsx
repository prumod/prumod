import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ReadingPrototypePage } from "../../pages/discovery/readingPrototype.js";

export const Route = createFileRoute("/prototype/reading")({
  validateSearch: z.object({
    variant: z
      .enum(["atual", "A", "B", "C", "D", "G", "H", "L1", "L2", "L3", "L4", "U1", "U2", "U3", "U4"])
      .optional()
      .catch(undefined),
    data: z.enum(["worst"]).optional().catch(undefined),
    n: z.number().int().min(0).optional().catch(undefined),
  }),
  component: ReadingPrototypePage,
});
