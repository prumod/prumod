import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";

const dialogClass =
  "m-auto grid w-[min(28rem,calc(100vw-2rem))] gap-3 rounded-lg border border-line bg-panel p-4 text-fg";

const cancelClass =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel px-3 py-1 text-xs text-fg hover:border-accent";

const confirmClass =
  "m-0 cursor-pointer rounded-[7px] border border-danger bg-danger px-3 py-1 text-xs font-medium text-on-danger";

/**
 * The question before something the person prepared is lost (PRD rule 8): «Tem a certeza?», what
 * is lost, and two answers. «Cancelar» has the focus, so Enter does not delete.
 */
export function ConfirmDelete({
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog
      open
      onOpenChange={(open, details) => {
        if (open) return;

        if (details.returnValue === "confirm") onConfirm();
        else onCancel();
      }}
    >
      <AlertDialogBackdrop />
      <AlertDialogContent className={dialogClass}>
        <div>
          <AlertDialogTitle className="m-0 text-sm font-semibold">Tem a certeza?</AlertDialogTitle>
          <AlertDialogDescription className="m-0 mt-1 text-xs text-muted">
            {message}
          </AlertDialogDescription>
        </div>
        <div className="flex justify-end gap-2">
          <AlertDialogClose className={cancelClass}>Cancelar</AlertDialogClose>
          <AlertDialogClose className={confirmClass} value="confirm">
            {confirmLabel}
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
