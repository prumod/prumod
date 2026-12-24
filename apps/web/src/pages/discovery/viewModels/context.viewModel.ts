import {
  citableFieldLabels,
  type CitationItemView,
  type CommentItemView,
  type ContextItemView,
  type ContextView,
} from "../modules/assistant/assistant.js";
import { plural } from "../../../shared/modules/discovery/discovery.js";

export type ContextTargetViewModel = { readonly id: string; readonly label: string };

type ContextItemBaseViewModel = {
  readonly id: string;
  readonly heading: string;
  readonly authorLabel: string | null;
  readonly text: string;
  readonly hasText: boolean;
  readonly asksBeforeDelete: boolean;
  readonly deleteMessage: string;
};

export type CommentRowViewModel = ContextItemBaseViewModel & {
  readonly kind: "comment";
  readonly count: string;
  readonly targets: readonly ContextTargetViewModel[];
};

export type CitationRowViewModel = ContextItemBaseViewModel & {
  readonly kind: "citation";
  readonly origin: string;
  readonly excerpt: string | null;
  readonly outsideRadius: boolean;
};

export type ContextItemViewModel = CommentRowViewModel | CitationRowViewModel;

export type ContextViewModel = {
  readonly title: string;
  readonly empty: string;
  readonly items: readonly ContextItemViewModel[];
  readonly clearNeedsConfirmation: boolean;
  readonly clearMessage: string;
};

export function namesOf(targets: CommentItemView["targets"]) {
  return [...new Set(targets.map((target) => target.name))].join(", ");
}

function countOf(item: CommentItemView) {
  const total =
    item.targetKind === "lotes"
      ? plural(item.targets.length, "lote", "lotes")
      : plural(item.targets.length, "local", "locais");

  const outside = item.targets.filter((target) => target.outsideRadius).length;

  return outside === 0 ? total : `${total} (${outside} fora do raio)`;
}

export function authorLabelOf(item: ContextItemView): string | null {
  return item.author === "assistant" ? "Assistente" : null;
}

function commentOf(item: CommentItemView): CommentRowViewModel {
  const hasText = item.text.trim() !== "";
  const kindLabel = item.targetKind === "lotes" ? "lotes" : "locais";
  const about = item.targets.length === 0 ? "" : ` sobre ${namesOf(item.targets)}`;

  return {
    kind: "comment",
    id: item.id,
    heading: hasText ? `Comentário · ${kindLabel}` : `Citação · ${kindLabel}`,
    authorLabel: authorLabelOf(item),
    count: countOf(item),
    targets: item.targets.map(({ id, label }) => ({ id, label })),
    text: item.text,
    hasText,
    asksBeforeDelete: hasText,
    deleteMessage: `Vai apagar ${hasText ? "o comentário" : "a citação"}${about}. Nada disto foi enviado.`,
  };
}

function citationOf(item: CitationItemView): CitationRowViewModel {
  return {
    kind: "citation",
    id: item.id,
    heading: `Citação · ${citableFieldLabels[item.field]}`,
    authorLabel: authorLabelOf(item),
    origin: item.origin,
    excerpt: item.excerpt,
    outsideRadius: item.outsideRadius,
    text: item.text,
    hasText: item.text.trim() !== "",
    asksBeforeDelete: false,
    deleteMessage: "Vai apagar a citação. Nada disto foi enviado.",
  };
}

function itemOf(item: ContextItemView): ContextItemViewModel {
  return item.kind === "comment" ? commentOf(item) : citationOf(item);
}

export const ContextViewModel = {
  fromDomain(context: ContextView): ContextViewModel {
    const items = context.items.map(itemOf);
    const counted = items.filter((item) => item.kind === "citation" || item.hasText).length;
    const commentsWithText = items.filter((item) => item.kind === "comment" && item.hasText).length;

    return {
      title: `Contexto (${counted}) · só segue ao Enviar`,
      empty: "Sem contexto. Use «Comentar» ou cite um excerto; selecionar não conta.",
      items,
      clearNeedsConfirmation: commentsWithText > 0,
      clearMessage: `Vai apagar ${plural(items.length, "item preparado", "itens preparados")}, incluindo ${plural(commentsWithText, "comentário com texto", "comentários com texto")}. Nada disto foi enviado.`,
    };
  },
};
