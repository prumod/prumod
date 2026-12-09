import type { ContextItemView, ContextView } from "../modules/assistant/assistant.js";

export type ContextItemViewModel = {
  readonly id: string;
  readonly heading: string;
  readonly count: string;
  /** The lotes or places as the list reads them: «Lote 1 de «Escola Básica de Marrazes»». */
  readonly targets: readonly { readonly id: string; readonly label: string }[];
  readonly text: string;
  readonly hasText: boolean;
  /** The confirmation before deleting a comment that has text. */
  readonly deleteMessage: string;
};

export type ContextViewModel = {
  readonly title: string;
  readonly empty: string;
  readonly items: readonly ContextItemViewModel[];
  /** Whether «Limpar tudo» asks for confirmation: some comment has text. */
  readonly clearNeedsConfirmation: boolean;
  /** The confirmation before «Limpar tudo». */
  readonly clearMessage: string;
};

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** The names of the lotes or places, each once: «Escola Básica de Marrazes, Pavilhão Desportivo». */
export function namesOf(targets: ContextItemView["targets"]) {
  return [...new Set(targets.map((target) => target.name))].join(", ");
}

/** «2 lotes (1 fora do raio)»: the targets, and how many of them the radius leaves outside. */
function countOf(item: ContextItemView) {
  const total =
    item.targetKind === "lotes"
      ? plural(item.targets.length, "lote", "lotes")
      : plural(item.targets.length, "local", "locais");

  const outside = item.targets.filter((target) => target.outsideRadius).length;

  return outside === 0 ? total : `${total} (${outside} fora do raio)`;
}

function itemOf(item: ContextItemView): ContextItemViewModel {
  const lotes = item.targetKind === "lotes";
  const hasText = item.text.trim() !== "";

  return {
    id: item.id,
    heading: `Comentário · ${lotes ? "lotes" : "locais"}`,
    count: countOf(item),
    targets: item.targets.map(({ id, label }) => ({ id, label })),
    text: item.text,
    hasText,
    deleteMessage: `Vai apagar o comentário${item.targets.length === 0 ? "" : ` sobre ${namesOf(item.targets)}`}. Nada disto foi enviado.`,
  };
}

export const ContextViewModel = {
  /** «Contexto (1) · só segue ao Enviar»: only comments with text count as context. */
  fromDomain(context: ContextView): ContextViewModel {
    const items = context.items.map(itemOf);
    const written = items.filter((item) => item.hasText).length;

    return {
      title: `Contexto (${written}) · só segue ao Enviar`,
      empty: "Sem contexto. Use «Comentar» ou cite um excerto; selecionar não conta.",
      items,
      clearNeedsConfirmation: written > 0,
      clearMessage: `Vai apagar ${plural(items.length, "item preparado", "itens preparados")}, incluindo ${plural(written, "comentário com texto", "comentários com texto")}. Nada disto foi enviado.`,
    };
  },
};
