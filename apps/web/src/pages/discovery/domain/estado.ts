export const estados = [
  "aberto",
  "prazoTerminado",
  "prazoNaoIndicado",
  "intencaoCancelamento",
] as const;

export type Estado = (typeof estados)[number];

/**
 * The estado of a concurso, from the fields the collector stored and the clock. «Intenção de
 * cancelamento» comes first, then «Prazo não indicado»; otherwise the concurso is open until its
 * deadline minute and the prazo has ended from then on.
 */
export function estadoOf(
  concurso: { deadline: Date | null; intencaoCancelamento: boolean },
  now: Date,
): Estado {
  if (concurso.intencaoCancelamento) return "intencaoCancelamento";

  if (concurso.deadline === null) return "prazoNaoIndicado";

  return now.getTime() < concurso.deadline.getTime() ? "aberto" : "prazoTerminado";
}
