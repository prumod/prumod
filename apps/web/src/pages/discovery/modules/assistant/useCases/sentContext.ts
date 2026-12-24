import type { CommentItemView, ContextItemView } from "../domain/contextView.js";

const AUTHORS = { person: "da pessoa", assistant: "do assistente" } as const;

export const COMMENT_REQUEST_LINE = "(comentário enviado sem pedido à parte)";

export function renderSentContext(views: readonly ContextItemView[]): string {
  return views.map(renderItem).join("\n");
}

function renderItem(view: ContextItemView): string {
  const author = AUTHORS[view.author];

  if (view.kind === "comment") {
    const targets = view.targets.map((target) => targetText(view, target)).join("; ");

    return `Comentário ${author} sobre ${targets === "" ? "nenhum lote nem local" : targets}: «${view.text}»`;
  }

  const excerpt = view.excerpt === null ? "sem excerto" : `excerto «${view.excerpt}»`;
  const note = view.text === "" ? "" : ` · nota «${view.text}»`;

  return `Citação ${author} (${view.origin}): ${excerpt}${note}`;
}

function targetText(view: CommentItemView, target: CommentItemView["targets"][number]): string {
  return view.targetKind === "lotes" && !target.outsideRadius
    ? `${target.label} (loteId ${target.id})`
    : target.label;
}
