import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { useState } from "react";
import { clearUnsentContext } from "../../modules/assistant/useCases/clearUnsentContext/clearUnsentContext.controller.js";
import { deleteContextItem } from "../../modules/assistant/useCases/deleteContextItem/deleteContextItem.controller.js";
import { editContextItem } from "../../modules/assistant/useCases/editContextItem/editContextItem.controller.js";
import { getContext } from "../../modules/assistant/useCases/getContext/getContext.controller.js";
import { ContextViewModel, type ContextItemViewModel } from "../../viewModels/context.viewModel.js";
import { CommentBox } from "./commentBox.js";
import { ConfirmDelete } from "./confirmDelete.js";
import { refusalMessage } from "./refusalMessage.js";

const smallButton =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel px-2 py-0.5 text-xs text-fg hover:border-accent";

const menuClass = "min-w-28 rounded-md border border-line bg-panel p-1 text-xs text-fg shadow-md";

const menuItemClass =
  "cursor-pointer rounded px-2 py-1 data-highlighted:bg-accent-soft data-highlighted:text-fg";

export const contextQueryKey = ["context"] as const;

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
  return (
    <li
      data-context-item-id={item.id}
      aria-label={`${item.heading}: ${item.labels.join(", ")}`}
      className="rounded-md border border-line bg-panel2 px-2.5 py-2 text-xs"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{item.heading}</span>
        <span className="flex items-baseline gap-2 text-muted">
          {item.count}
          <Menu
            onAction={(value) => {
              if (value === "edit") onEdit();
              else onDelete();
            }}
          >
            <MenuTrigger aria-label="Opções do comentário" className={smallButton}>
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
      <ul className="m-0 mt-1 list-none p-0 text-muted">
        {item.labels.map((label) => (
          <li key={label}>{label}</li>
        ))}
      </ul>
      {item.hasText ? (
        <p className="m-0 mt-1.5 whitespace-pre-wrap break-words">{item.text}</p>
      ) : (
        <p className="m-0 mt-1.5 text-muted">Sem texto</p>
      )}
    </li>
  );
}

/**
 * What the person prepared for the assistant and has not sent (PRD stories 30e and 32): the
 * comments, each with a «…» menu to edit or delete it, and «Limpar tudo». Only comments with text
 * ask for confirmation before they are lost (PRD rule 8). Nothing here reaches the assistant.
 */
export function ContextList() {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<Asking | null>(null);

  const context = useQuery({ queryKey: contextQueryKey, queryFn: () => getContext() });

  if (context.data === undefined) return null;

  const view = ContextViewModel.fromDomain(context.data);

  async function changed(work: Promise<unknown>) {
    try {
      await work.catch(async (refusal: Error | Response) => {
        throw await refusalMessage(refusal);
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: contextQueryKey });
    }
  }

  function remove(item: ContextItemViewModel) {
    setAsking(null);
    void changed(deleteContextItem({ data: { id: item.id } })).catch(() => {});
  }

  function clearAll() {
    setAsking(null);
    void changed(clearUnsentContext()).catch(() => {});
  }

  function ask(next: Asking) {
    if (next.kind === "delete" && !next.item.hasText) remove(next.item);
    else if (next.kind === "clear" && !view.clearNeedsConfirmation) clearAll();
    else setAsking(next);
  }

  return (
    <section
      aria-label="Contexto por enviar"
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
      {asking?.kind === "edit" ? (
        <CommentBox
          title="Editar comentário"
          about={asking.item.labels}
          initialText={asking.item.text}
          onSave={async (text) => {
            await changed(editContextItem({ data: { id: asking.item.id, text } }));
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
