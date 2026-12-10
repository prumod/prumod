import type { CommentItemView, ContextItemView } from "../domain/contextView.js";

const AUTHORS = { person: "da pessoa", assistant: "do assistente" } as const;

/**
 * The request line of a turn whose message is a comment sent on its own («Enviar ao assistente»):
 * the comment is in the sent context, so the request line says only that no question came with it.
 */
export const COMMENT_REQUEST_LINE = "(comentário enviado sem pedido à parte)";

/**
 * The comments and citations sent with one turn, as the model reads them. Each view is the page's
 * own view of the item, so a lote or a concurso outside the radius shows only what the views give:
 * its title, its distance and the radius, and no excerpt (design «Model input», «Sent comments»).
 * ModelInput marks this text as sent context; it neutralises the markers inside the text.
 */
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

/**
 * A comment's target as the model reads it. Two concursos can share a title, so a lote inside the
 * radius also carries its id, the one the lote actions take; a lote outside the radius shows only
 * its concurso title, its distance and the radius.
 */
function targetText(view: CommentItemView, target: CommentItemView["targets"][number]): string {
  return view.targetKind === "lotes" && !target.outsideRadius
    ? `${target.label} (loteId ${target.id})`
    : target.label;
}
