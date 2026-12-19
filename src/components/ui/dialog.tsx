import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

export const backdropMotion =
  "transition-opacity duration-[160ms] starting:opacity-0 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 data-[ending-style]:duration-[110ms] motion-reduce:transition-none";

export const sheetMotion = cn(
  "transition-[translate,scale,opacity] duration-[180ms] ease-pv-out starting:opacity-0 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 data-[ending-style]:duration-[120ms] motion-reduce:transition-none",
  "motion-safe:max-md:starting:translate-y-5 motion-safe:max-md:data-[starting-style]:translate-y-5 motion-safe:max-md:data-[ending-style]:translate-y-3",
  "motion-safe:md:starting:scale-95 motion-safe:md:data-[starting-style]:scale-95 motion-safe:md:data-[ending-style]:scale-95",
);

const BACKDROP = cn("fixed inset-0 z-40 bg-black/45 backdrop-blur-[5px]", backdropMotion);

const POPUP = cn(
  sheetMotion,
  "pv-focus fixed z-50 flex flex-col gap-4 bg-pv-paper p-6 text-pv-ink shadow-2xl outline-none",
  "inset-x-0 bottom-0 max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-t-[28px] pb-safe-or-6",
  "md:inset-auto md:start-1/2 md:top-1/2 md:w-[min(480px,calc(100vw-32px))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[28px] md:pb-6",
);

const TITLE = "pe-10 text-[28px] font-bold leading-[1.15] tracking-[-0.04em]";
const DESCRIPTION = "text-pv-body leading-[1.45] text-pv-muted";

interface ModalProps {
  className?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}

/** Selection and form surfaces. A phone gets a bottom sheet with an explicit close action. */
export function Modal({ className, open, onOpenChange, title, description, children }: ModalProps) {
  return (
    <Dialog.Root onOpenChange={onOpenChange} open={open}>
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP} />
        <Dialog.Popup className={cn(POPUP, className)}>
          <Dialog.Close
            aria-label="Close"
            className="pv-focus pv-hit pv-press absolute end-4 top-4 inline-flex size-9 items-center justify-center rounded-full bg-(--app-cream) text-(--app-brick) hover:brightness-95"
          >
            <X aria-hidden className="size-5" />
          </Dialog.Close>
          <Dialog.Title className={TITLE}>{title}</Dialog.Title>
          {description ? (
            <Dialog.Description className={DESCRIPTION}>{description}</Dialog.Description>
          ) : null}
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
}

/** Irreversible actions. Cancel and Escape keep all state and return focus to the opener. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  busy,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <AlertDialog.Root onOpenChange={onOpenChange} open={open}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={BACKDROP} />
        <AlertDialog.Popup className={POPUP}>
          <AlertDialog.Title className={TITLE}>{title}</AlertDialog.Title>
          <AlertDialog.Description className={DESCRIPTION}>{description}</AlertDialog.Description>
          <div className="mt-2 flex flex-col gap-3">
            <Button busy={busy} onClick={onConfirm}>
              {confirmLabel}
            </Button>
            <AlertDialog.Close render={<Button variant="secondary" />}>
              {cancelLabel}
            </AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
