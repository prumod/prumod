import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { useState } from "react";
import type { ContextView } from "../../modules/assistant/assistant.js";
import { ContextViewModel, type ContextItemViewModel } from "../../viewModels/context.viewModel.js";
import { CommentBox, citationCopy, commentCopy } from "./commentBox.js";
import { ConfirmDelete } from "./confirmDelete.js";
import { refusalMessage } from "./refusalMessage.js";
import {
  rememberedHeight,
  visibleIfRemembered,
} from "../../../../shared/rememberedSizes/rememberedSizes.js";

/** A comment without text is listed, edited and named as a citação (see `commentOf`). */
function isShownAsCitation(item: ContextItemViewModel) {
  return item.kind === "citation" || !item.hasText;
}

const smallButton =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel px-2 py-0.5 text-xs text-fg hover:border-accent";

const menuClass = "min-w-28 rounded-md border border-line bg-panel p-1 text-xs text-fg shadow-md";

const menuItemClass =
  "cursor-pointer rounded px-2 py-1 data-highlighted:bg-accent-soft data-highlighted:text-fg";

export const contextQueryKey = ["context"] as const;

/** What the list asks the server to do; a refused call rejects with the `Response` or the `Error`. */
export type ContextOperations = {
  load(): Promise<ContextView>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
  edit(id: string, text: string): Promise<void>;
};

// Its text gives the placeholder the height of an empty list.
const emptyContext = ContextViewModel.fromDomain({
  items: [],
  marks: { loteIds: [], placeIds: [] },
});

type Asking =
  | { readonly kind: "edit"; readonly item: ContextItemViewModel }
  | { readonly kind: "delete"; readonly item: ContextItemViewModel }
  | { readonly kind: "clear" };

function ContextItemRow({
  item,
  onEdit,
  onDelete,
}: {
  item: ContextItemViewModel;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const shownAsCitation = isShownAsCitation(item);
  const label = shownAsCitation ? "Opções da citação" : "Opções do comentário";

  return (
    <li
      data-context-item-id={item.id}
      data-context-item-kind={shownAsCitation ? "citation" : "comment"}
      aria-label={
        item.kind === "comment"
          ? `${item.heading}: ${item.targets.map((target) => target.label).join(", ")}`
          : `${item.heading}: ${item.origin}`
      }
      className="rounded-md border border-line bg-panel2 px-2.5 py-2 text-xs"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-baseline gap-2">
          <span className="font-semibold">{item.heading}</span>
          {item.authorLabel === null ? null : (
            <span className="rounded border border-line px-1 text-muted">{item.authorLabel}</span>
          )}
        </span>
        <span className="flex items-baseline gap-2 text-muted">
          {item.kind === "comment" ? item.count : null}
          <Menu
            onAction={(value) => {
              if (value === "edit") onEdit();
              else onDelete();
            }}
          >
            <MenuTrigger aria-label={label} className={smallButton}>
              …
            </MenuTrigger>
            <MenuContent className={menuClass}>
              <MenuItem value="edit" className={menuItemClass}>
                Editar
              </MenuItem>
              <MenuItem value="delete" className={menuItemClass}>
                Apagar
              </MenuItem>
            </MenuContent>
          </Menu>
        </span>
      </div>
      {item.kind === "comment" ? (
        <>
          <ul className="m-0 mt-1 list-none p-0 text-muted">
            {item.targets.map((target) => (
              <li key={target.id}>{target.label}</li>
            ))}
          </ul>
          {item.hasText ? (
            <p className="m-0 mt-1.5 whitespace-pre-wrap break-words">{item.text}</p>
          ) : (
            <p className="m-0 mt-1.5 text-muted">Sem texto</p>
          )}
        </>
      ) : (
        <>
          <p className="m-0 mt-1 text-muted">{item.origin}</p>
          {item.excerpt === null ? (
            <p className="m-0 mt-1.5 text-muted">Fora do raio: o excerto não se mostra.</p>
          ) : (
            <q className="mt-1.5 block whitespace-pre-wrap break-words">{item.excerpt}</q>
          )}
          {item.hasText ? (
            <p className="m-0 mt-1.5 whitespace-pre-wrap break-words">
              <span className="text-muted">Nota: </span>
              {item.text}
            </p>
          ) : null}
        </>
      )}
    </li>
  );
}

/**
 * What the person prepared for the assistant and has not sent (PRD stories 30e and 32): the
 * comments, each with a «…» menu to edit or delete it, and «Limpar tudo». Only comments with text
 * ask for confirmation before they are lost (PRD rule 8). Nothing here reaches the assistant.
 */
export function ContextList({
  operations,
  loading = false,
  unread = false,
}: {
  operations: ContextOperations;
  /** True in the page's placeholder: nothing is read. */
  loading?: boolean;
  /**
   * True until the panel around it has read all it shows: the list then only keeps its room. It must not
   * switch the read off: a failed read would start again as soon as it failed, without end.
   */
  unread?: boolean;
}) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const context = useQuery({
    queryKey: contextQueryKey,
    queryFn: () => operations.load(),
    enabled: !loading,
  });

  if (unread || context.data === undefined) {
    return context.isError ? (
      <p role="alert" className="m-0 border-b border-line bg-panel px-3 py-2.5 text-xs">
        Não foi possível carregar o contexto.
      </p>
    ) : (
      <div
        aria-hidden="true"
        className="shrink-0 overflow-hidden border-b border-line bg-panel px-3 py-2.5 text-xs"
        style={{
          height: rememberedHeight("context"),
          visibility: visibleIfRemembered("assistant"),
        }}
      >
        <p className="m-0 text-transparent">{emptyContext.empty}</p>
      </div>
    );
  }

  const view = ContextViewModel.fromDomain(context.data);

  const editCopy =
    asking?.kind === "edit" && isShownAsCitation(asking.item) ? citationCopy : commentCopy;

  async function changed(work: Promise<void>, fallback: string) {
    try {
      await work.catch(async (refusal: Error | Response) => {
        throw await refusalMessage(refusal, fallback);
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: contextQueryKey });
    }
  }

  function remove(item: ContextItemViewModel) {
    setAsking(null);
    setProblem(null);

    const fallback = isShownAsCitation(item)
      ? "Não foi possível apagar a citação."
      : "Não foi possível apagar o comentário.";

    void changed(operations.remove(item.id), fallback).catch((refusal: Error) =>
      setProblem(refusal.message),
    );
  }

  function clearAll() {
    setAsking(null);
    setProblem(null);
    void changed(operations.clear(), "Não foi possível limpar o contexto.").catch(
      (refusal: Error) => setProblem(refusal.message),
    );
  }

  function ask(next: Asking) {
    if (next.kind === "delete" && !next.item.asksBeforeDelete) remove(next.item);
    else if (next.kind === "clear" && !view.clearNeedsConfirmation) clearAll();
    else setAsking(next);
  }

  return (
    <section
      aria-label="Contexto por enviar"
      data-size-name="context"
      className="border-b border-line bg-panel px-3 py-2.5 text-xs"
    >
      {view.items.length === 0 ? (
        <p className="m-0 text-muted">{view.empty}</p>
      ) : (
        <>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <h3 className="m-0 text-xs font-semibold">{view.title}</h3>
            <Button className={smallButton} onClick={() => ask({ kind: "clear" })}>
              Limpar tudo
            </Button>
          </div>
          <ul className="m-0 flex max-h-56 list-none flex-col gap-1.5 overflow-auto p-0">
            {view.items.map((item) => (
              <ContextItemRow
                key={item.id}
                item={item}
                onEdit={() => setAsking({ kind: "edit", item })}
                onDelete={() => ask({ kind: "delete", item })}
              />
            ))}
          </ul>
        </>
      )}
      {problem === null ? null : (
        <p role="alert" className="m-0 mt-1.5 text-xs">
          {problem}
        </p>
      )}
      {asking?.kind === "edit" ? (
        <CommentBox
          title={
            asking.item.kind === "citation"
              ? "Editar nota da citação"
              : isShownAsCitation(asking.item)
                ? "Editar citação"
                : "Editar comentário"
          }
          fieldLabel={isShownAsCitation(asking.item) ? "Nota da citação" : "Texto do comentário"}
          about={
            asking.item.kind === "comment"
              ? asking.item.targets.map((target) => target.label)
              : [asking.item.origin]
          }
          copy={editCopy}
          initialText={asking.item.text}
          onSave={async (text) => {
            await changed(operations.edit(asking.item.id, text), editCopy.saveFailure);
            setProblem(null);
            setAsking(null);
          }}
          onCancel={() => setAsking(null)}
        />
      ) : null}
      {asking?.kind === "delete" ? (
        <ConfirmDelete
          message={asking.item.deleteMessage}
          confirmLabel="Apagar"
          onConfirm={() => remove(asking.item)}
          onCancel={() => setAsking(null)}
        />
      ) : null}
      {asking?.kind === "clear" ? (
        <ConfirmDelete
          message={view.clearMessage}
          confirmLabel="Limpar tudo"
          onConfirm={clearAll}
          onCancel={() => setAsking(null)}
        />
      ) : null}
    </section>
  );
}
