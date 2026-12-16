import {
  formatCount,
  formatEuros,
  prazoText,
  type ConcursoGroup,
} from "../../../shared/modules/discovery/discovery.js";

export const demoQuestions = [
  "Quantos lotes há?",
  "Qual é o próximo prazo?",
  "Qual é o lote de maior valor?",
];

export function demoAnswer(question: string, groups: readonly ConcursoGroup[]) {
  const words = question.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const lotes = groups.flatMap((group) => group.lotes);

  if (!lotes.length) return "Não há lotes nesta lista. Experimente limpar os filtros.";

  if (/prazo|termina|fecha/.test(words)) {
    const [next] = groups
      .filter((group) => group.estado === "aberto" && group.deadline !== null)
      .sort((a, b) => Date.parse(a.deadline ?? "") - Date.parse(b.deadline ?? ""));

    return next
      ? `${next.titulo} — ${prazoText(next.deadline)}.`
      : "Não há concursos abertos com prazo indicado nesta lista.";
  }

  if (/maior valor|mais caro|mais elevado/.test(words)) {
    const [highest] = lotes
      .filter((lote) => lote.valorCents !== null)
      .sort((a, b) => (b.valorCents ?? 0) - (a.valorCents ?? 0));

    return highest?.valorCents == null
      ? "Nenhum lote nesta lista tem valor anunciado."
      : `Entre os lotes com valor anunciado, «${highest.obra}» tem o maior valor (${formatEuros(highest.valorCents)}).`;
  }

  if (/quant[oa]s|numero de|resumo/.test(words)) {
    const count = groups.length === 1 ? "1 concurso" : `${groups.length} concursos`;

    return `A lista mostra ${formatCount(lotes.length)} em ${count}.`;
  }

  return "Nesta demonstração posso contar os lotes, indicar o próximo prazo ou encontrar o lote de maior valor. Escolha uma das perguntas.";
}
