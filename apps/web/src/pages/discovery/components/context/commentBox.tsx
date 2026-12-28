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
import { useEffect, useRef, useState } from "react";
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

export type BoxCopy = {
  readonly placeholder: string;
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

type SubmissionState =
  | { readonly kind: "idle" }
  | { readonly kind: "saving" }
  | { readonly kind: "failed"; readonly message: string };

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
  fieldLabel?: string;
  about: readonly string[];
  initialText: string;
  copy?: BoxCopy;
  blockedReason?: string;
  sendToAssistant?: (text: string) => Promise<void>;
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [sendNow, setSendNow] = useState(false);
  const [submission, setSubmission] = useState<SubmissionState>({ kind: "idle" });
  const mounted = useRef(true);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  async function save() {
    if (inFlight.current) return;

    inFlight.current = true;
    setSubmission({ kind: "saving" });

    try {
      await (sendNow && sendToAssistant !== undefined ? sendToAssistant(text) : onSave(text));

      if (mounted.current) setSubmission({ kind: "idle" });
    } catch (error) {
      if (mounted.current) {
        setSubmission({
          kind: "failed",
          message: error instanceof Error ? error.message : copy.saveFailure,
        });
      }
    } finally {
      inFlight.current = false;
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
        {submission.kind === "failed" ? (
          <p role="alert" className="m-0 text-xs text-danger">
            {submission.message}
          </p>
        ) : null}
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
            disabled={submission.kind === "saving" || blockedReason !== undefined}
            onClick={() => void save()}
          >
            Guardar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
