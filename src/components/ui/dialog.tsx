import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

const BACKDROP =
  "fixed inset-0 z-40 bg-black/45 backdrop-blur-[5px] transition-opacity duration-[120ms] data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 data-[starting-style]:duration-[180ms] motion-reduce:transition-none";

const POPUP = cn(
  "pv-focus fixed z-50 flex flex-col gap-4 bg-pv-paper p-6 text-pv-ink shadow-2xl outline-none",
  "inset-x-0 bottom-0 max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-t-[28px] pb-safe-or-6",
  "origin-bottom transition-[transform,opacity] duration-[120ms] ease-pv-out data-[starting-style]:translate-y-6 data-[starting-style]:opacity-0 data-[ending-style]:translate-y-6 data-[ending-style]:opacity-0 data-[starting-style]:duration-[180ms]",
  "md:inset-auto md:start-1/2 md:top-1/2 md:w-[min(480px,calc(100vw-32px))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[28px] md:pb-6",
  "md:origin-center md:data-[starting-style]:translate-y-[-50%] md:data-[starting-style]:scale-95 md:data-[ending-style]:translate-y-[-50%] md:data-[ending-style]:scale-95",
  "motion-reduce:transition-none motion-reduce:data-[starting-style]:transform-none",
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
