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
  /** «Assistente» for an item the assistant wrote and the person has not edited; null otherwise. */
  readonly authorLabel: string | null;
  /** The comment's text, or the citation's note. */
  readonly text: string;
  readonly hasText: boolean;
  /** The confirmation before deleting. Only a comment with text asks (PRD rule 8). */
  readonly asksBeforeDelete: boolean;
  readonly deleteMessage: string;
};

/** A prepared comment: the lotes or places it refers to, and how many of them. */
export type CommentRowViewModel = ContextItemBaseViewModel & {
  readonly kind: "comment";
  readonly count: string;
  /** The lotes or places as the list reads them: «Lote 1 de «Escola Básica de Marrazes»». */
  readonly targets: readonly ContextTargetViewModel[];
};

/** A prepared citation: its excerpt and where it came from. */
export type CitationRowViewModel = ContextItemBaseViewModel & {
  readonly kind: "citation";
  readonly origin: string;
  /** Null when the radius leaves the concurso outside: the excerpt is not shown. */
  readonly excerpt: string | null;
  readonly outsideRadius: boolean;
};

export type ContextItemViewModel = CommentRowViewModel | CitationRowViewModel;

export type ContextViewModel = {
  readonly title: string;
  readonly empty: string;
  readonly items: readonly ContextItemViewModel[];
  /** Whether «Limpar tudo» asks for confirmation: some comment has text. */
  readonly clearNeedsConfirmation: boolean;
  /** The confirmation before «Limpar tudo». */
  readonly clearMessage: string;
};

/** The names of the lotes or places, each once: «Escola Básica de Marrazes, Pavilhão Desportivo». */
export function namesOf(targets: CommentItemView["targets"]) {
  return [...new Set(targets.map((target) => target.name))].join(", ");
}

/** «2 lotes (1 fora do raio)»: the targets, and how many of them the radius leaves outside. */
function countOf(item: CommentItemView) {
  const total =
    item.targetKind === "lotes"
      ? plural(item.targets.length, "lote", "lotes")
      : plural(item.targets.length, "local", "locais");

  const outside = item.targets.filter((target) => target.outsideRadius).length;

  return outside === 0 ? total : `${total} (${outside} fora do raio)`;
}

/** Who wrote the item, when the list must say so: the assistant, until the person edits it. */
export function authorLabelOf(item: ContextItemView): string | null {
  return item.author === "assistant" ? "Assistente" : null;
}

/**
 * A comment without text is a citação in the list: a reference to its lotes or places, with no
 * text of the person's own. It keeps the comment's entity, so it is not counted or sent (PRD story
 * 32), and its row says «Citação».
 */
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
  /**
   * «Contexto (2) · só segue ao Enviar»: a citation always counts; a comment counts with its text
   * (PRD story 32: a comment without text is not context yet).
   */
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
