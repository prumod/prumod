import { z } from "zod";

const option = z.enum(["rec", "alt"]).optional().catch(undefined);

export const prototypeSearch = {
  ui: z.enum(["atual", "novo"]).optional().catch(undefined),
  q6: option,
  q7: option,
  q9: option,
  q10: option,
};

export const prototypeKeys = ["ui", "q6", "q7", "q9", "q10"] as const;

export type PrototypeSearch = {
  ui?: "atual" | "novo";
  q6?: "rec" | "alt";
  q7?: "rec" | "alt";
  q9?: "rec" | "alt";
  q10?: "rec" | "alt";
};

export type PrototypeOptions = {
  readonly novo: boolean;
  readonly selectInConcurso: boolean;
  readonly groupIdentical: boolean;
  readonly categoriaOnlyInConcurso: boolean;
  readonly descricaoCollapsed: boolean;
};

export function prototypeOptions(search: PrototypeSearch): PrototypeOptions {
  return {
    novo: search.ui === "novo",
    selectInConcurso: search.q6 === "alt",
    groupIdentical: search.q7 !== "rec",
    categoriaOnlyInConcurso: search.q9 !== "rec",
    descricaoCollapsed: search.q10 !== "rec",
  };
}
