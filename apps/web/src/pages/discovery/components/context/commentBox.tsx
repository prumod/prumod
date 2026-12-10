import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Textarea } from "@ui-sdk/react/textarea";
import { useState } from "react";
import { MAX_CONTEXT_TEXT_LENGTH } from "../../modules/assistant/assistant.js";

const dialogClass =
  "m-auto grid w-[min(34rem,calc(100vw-2rem))] gap-3 rounded-lg border border-line bg-panel p-4 text-fg";

const titleClass = "m-0 text-sm font-semibold";

const describedClass = "m-0 mt-1 text-xs text-muted";

const fieldClass =
  "w-full resize-y rounded-[7px] border border-line bg-panel2 px-2.5 py-2 text-xs text-fg focus:border-accent";

const cancelClass =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel px-3 py-1 text-xs text-fg hover:border-accent";

const saveClass =
  "m-0 cursor-pointer rounded-[7px] border border-accent bg-accent px-3 py-1 text-xs font-medium text-onaccent disabled:opacity-60";

/** The words a box uses for its text: a comment's, or a citation's note. */
export type BoxCopy = {
  readonly placeholder: string;
  /** Said when saving fails with something that is not a reason the server gave. */
  readonly saveFailure: string;
  readonly tooLong: string;
};

export const commentCopy: BoxCopy = {
  placeholder: "Escreva o comentário…",
  saveFailure: "Não foi possível guardar o comentário.",
  tooLong: "O comentário pode ter no máximo 2 000 caracteres.",
};

export const citationCopy: BoxCopy = {
  placeholder: "Escreva a nota…",
  saveFailure: "Não foi possível guardar a nota.",
  tooLong: "A nota pode ter no máximo 2 000 caracteres.",
};

/**
 * The box where a person writes or changes a comment or a citation's note: a text field with
 * «Cancelar» and «Guardar» (PRD story 30a). It names the lotes, places or excerpt it is about.
 * Nothing leaves the page until «Guardar»; the text may be empty. A `blockedReason` says why the
 * box cannot save what it would save, and keeps «Guardar» disabled.
 */
export function CommentBox({
  title,
  fieldLabel = "Texto do comentário",
  about,
  initialText,
  copy = commentCopy,
  blockedReason,
  sendToAssistant,
  onSave,
  onCancel,
}: {
  title: string;
  /** The name of the text field: «Texto do comentário», or «Nota da citação» for a citation's note. */
  fieldLabel?: string;
  /** The lotes or places the comment is about, or the excerpt the citation takes, as the person reads them. */
  about: readonly string[];
  initialText: string;
  copy?: BoxCopy;
  blockedReason?: string;
  /**
   * When given, the box offers «Enviar ao assistente», unticked: «Guardar» with it ticked sends the
   * comment to the assistant on its own, instead of keeping it as unsent context (story 30a).
   */
  sendToAssistant?: (text: string) => Promise<void>;
  /** Resolves when the comment is saved and the box can close; rejects with the reason to show. */
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [sendNow, setSendNow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setProblem(null);

    try {
      await (sendNow && sendToAssistant !== undefined ? sendToAssistant(text) : onSave(text));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : copy.saveFailure);
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogBackdrop />
      <DialogContent className={dialogClass}>
        <div>
          <DialogTitle className={titleClass}>{title}</DialogTitle>
          <DialogDescription className={describedClass}>
            Sobre {about.length === 0 ? "…" : about.join(", ")}
          </DialogDescription>
        </div>
        <Textarea
          className={fieldClass}
          aria-label={fieldLabel}
          placeholder={copy.placeholder}
          rows={4}
          maxLength={MAX_CONTEXT_TEXT_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {text.length >= MAX_CONTEXT_TEXT_LENGTH ? (
          <p role="status" className="m-0 text-xs text-amber">
            {copy.tooLong}
          </p>
        ) : null}
        {blockedReason === undefined ? null : (
          <p role="alert" className="m-0 text-xs text-danger">
            {blockedReason}
          </p>
        )}
        {problem === null ? null : (
          <p role="alert" className="m-0 text-xs text-danger">
            {problem}
          </p>
        )}
        {sendToAssistant === undefined ? null : (
          <label className="flex items-center gap-2 text-xs text-fg">
            <input
              type="checkbox"
              className="size-3.5 accent-accent"
              checked={sendNow}
              onChange={(event) => setSendNow(event.target.checked)}
            />
            Enviar ao assistente
          </label>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose className={cancelClass}>Cancelar</DialogClose>
          <Button
            className={saveClass}
            disabled={saving || blockedReason !== undefined}
            onClick={() => void save()}
          >
            Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
