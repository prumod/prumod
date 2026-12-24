export const estados = [
  "aberto",
  "prazoTerminado",
  "prazoNaoIndicado",
  "intencaoCancelamento",
] as const;

export type Estado = (typeof estados)[number];

export function estadoOf(
  concurso: { deadline: Date | null; intencaoCancelamento: boolean },
  now: Date,
): Estado {
  if (concurso.intencaoCancelamento) return "intencaoCancelamento";

  if (concurso.deadline === null) return "prazoNaoIndicado";

  return now.getTime() < concurso.deadline.getTime() ? "aberto" : "prazoTerminado";
}
