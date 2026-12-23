import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import {
  assistantModeLabels,
  type AssistantMode,
  type ConversationView,
} from "../modules/assistant/assistant.js";
import { getConversation } from "../modules/assistant/useCases/getConversation/getConversation.controller.js";
import { setAssistantMode } from "../modules/assistant/useCases/setAssistantMode/setAssistantMode.controller.js";

const modes = ["confirm", "off"] as const satisfies readonly AssistantMode[];

/**
 * «Opções»: where the person chooses what the assistant does when it wants to change data, in
 * initial-visual's `.pop` look (PRD story 45). The mode is the person's own and is stored on the
 * server, so it survives a reload.
 */
export function AssistantOptions() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const container = useRef<HTMLDivElement>(null);

  const conversation = useQuery({
    queryKey: ["assistantConversation"],
    queryFn: () => getConversation(),
  });

  const choose = useMutation({
    mutationFn: (mode: AssistantMode) => setAssistantMode({ data: { mode } }),
    onSuccess: (mode) => {
      queryClient.setQueryData<ConversationView>(["assistantConversation"], (previous) =>
        previous === undefined ? previous : { ...previous, mode },
      );
    },
  });

  // The choice is held in this component's own state, so the radio is already checked when the
  // click event ends: a value that arrives later (the mutation state) would first flash back.
  const [chosen, setChosen] = useState<AssistantMode | undefined>(undefined);
  const mode = chosen ?? conversation.data?.mode;

  // Esc and a click or touch outside the popover close it, as in any popover.
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    const onPointerDown = (event: PointerEvent) => {
      const inside = event.target instanceof Node && container.current?.contains(event.target);

      if (!inside) setOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={container}>
      <button
        type="button"
        aria-label="Opções"
        title="Opções"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popoverId}
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[7px] border border-transparent bg-transparent p-0 text-muted hover:bg-panel2 hover:text-fg aria-expanded:bg-panel2 aria-expanded:text-fg"
        onClick={() => setOpen((current) => !current)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-4 w-4 flex-none"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
      </button>
      {open ? (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Opções"
          className="absolute right-0 z-40 mt-1 w-[280px] rounded-[10px] border border-line bg-panel p-3 shadow-[0_4px_16px_var(--shadow)]"
        >
          <h2 className="m-0 mb-2 text-popover-title">Opções</h2>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1 p-0 text-xs text-muted">
              Alterações de dados do assistente
            </legend>
            {modes.map((each) => (
              <label key={each} className="flex cursor-pointer items-center gap-2 py-1 text-xs">
                <input
                  type="radio"
                  name="assistantMode"
                  value={each}
                  checked={mode === each}
                  disabled={mode === undefined}
                  className="m-0 size-auto w-auto max-w-none flex-none p-0 accent-accent"
                  onChange={() => {
                    setChosen(each);
                    choose.mutate(each, { onSettled: () => setChosen(undefined) });
                  }}
                />
                {assistantModeLabels[each]}
              </label>
            ))}
          </fieldset>
        </div>
      ) : null}
    </div>
  );
}
