import type { CommentItemView, ContextItemView } from "../modules/assistant/assistant.js";
import { authorLabelOf, namesOf } from "../viewModels/context.viewModel.js";

export function commentLabel(comment: CommentItemView) {
  return `Comentário sobre “${namesOf(comment.targets)}”`;
}

export function CommentMessage({
  comment,
  text,
  onOpen,
}: {
  readonly comment: CommentItemView;
  readonly text: string;
  readonly onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-comment-message
      className="m-0 max-w-[85%] cursor-pointer self-end rounded-[10px] rounded-br-[3px] bg-accent px-2.5 py-2 text-left text-xs break-words text-onaccent"
      onClick={onOpen}
    >
      <span className="block text-caption font-semibold opacity-80">{commentLabel(comment)}</span>{" "}
      <span className="whitespace-pre-wrap">{text}</span>
    </button>
  );
}

function sentTextOf(item: ContextItemView): string {
  if (item.kind === "comment") {
    const label = `Comentário sobre ${item.targets.map((target) => target.label).join(", ")}`;

    return item.text.trim() === "" ? label : `${label}: «${item.text}»`;
  }

  const citation = `Citação (${item.origin}): «${item.excerpt ?? "sem excerto"}»`;

  return item.text.trim() === "" ? citation : `${citation} · Nota: ${item.text}`;
}

export function SentItems({ items }: { readonly items: readonly ContextItemView[] }) {
  return (
    <ul
      aria-label="Contexto enviado com o pedido"
      data-sent-with-request
      className="m-0 flex list-none flex-col gap-1 p-0"
    >
      {items.map((item) => {
        const authorLabel = authorLabelOf(item);

        return (
          <li
            key={item.id}
            data-sent-item
            className="rounded-[7px] border border-line bg-panel px-2 py-1.5 text-xs text-fg"
          >
            {authorLabel === null ? null : (
              <span className="mr-1.5 rounded border border-line px-1 text-muted">
                {authorLabel}
              </span>
            )}
            {sentTextOf(item)}
          </li>
        );
      })}
    </ul>
  );
}
