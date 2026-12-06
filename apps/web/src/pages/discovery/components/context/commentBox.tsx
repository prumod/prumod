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

const LIMIT_MESSAGE = "O comentário pode ter no máximo 2 000 caracteres.";

/**
 * The box where a person writes or changes a comment: a text field with «Cancelar» and «Guardar»
 * (PRD story 30a). It names the lotes or places the comment is about. Nothing leaves the page
 * until «Guardar»; the text may be empty.
 */
export function CommentBox({
  title,
  fieldLabel = "Texto do comentário",
  about,
  initialText,
  onSave,
  onCancel,
}: {
  title: string;
  /** The name of the text field: «Texto do comentário», or «Nota da citação» for a citation's note. */
  fieldLabel?: string;
  /** The lotes or places the comment is about, as the person reads them. */
  about: readonly string[];
  initialText: string;
  /** Resolves when the comment is saved and the box can close; rejects with the reason to show. */
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setProblem(null);

    try {
      await onSave(text);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Não foi possível guardar o comentário.");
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
          placeholder="Escreva o comentário…"
          rows={4}
          maxLength={MAX_CONTEXT_TEXT_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {text.length >= MAX_CONTEXT_TEXT_LENGTH ? (
          <p role="status" className="m-0 text-xs text-amber">
            {LIMIT_MESSAGE}
          </p>
        ) : null}
        {problem === null ? null : (
          <p role="alert" className="m-0 text-xs text-danger">
            {problem}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose className={cancelClass}>Cancelar</DialogClose>
          <Button className={saveClass} disabled={saving} onClick={() => void save()}>
            Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
