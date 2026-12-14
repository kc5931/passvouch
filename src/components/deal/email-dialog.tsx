import type { DealActions } from "~/components/deal/use-deal-actions";
import { EmailSource } from "~/components/email/email-source";
import type { EmailPick } from "~/components/email/email-source";
import { Modal } from "~/components/ui/dialog";
import { LiveStatus } from "~/components/ui/status";
import { toApiFailure } from "~/lib/errors";

type EmailMutation = DealActions["claim"];

interface EmailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dealId: string;
  kind: "seller_transfer_accepted" | "buyer_transfer_accepted";
  mutation: EmailMutation;
  title: string;
  description: string;
  uploadTitle: string;
  uploadHint: string;
  demoLabel: string;
  demoVariant: "match" | "wrong_seat";
}

/**
 * Sends one original email for review. A `processing` answer stays in the dialog until the live
 * update lands.
 */
export function EmailDialog({
  open,
  onOpenChange,
  dealId,
  kind,
  mutation,
  title,
  description,
  uploadTitle,
  uploadHint,
  demoLabel,
  demoVariant,
}: EmailDialogProps) {
  const processing = mutation.data?.status === "processing";
  const failure = mutation.isError ? toApiFailure(mutation.error).message : null;
  const pick = (email: EmailPick) =>
    mutation.mutate(email, {
      onSuccess: (result) => result.status === "accepted" && onOpenChange(false),
    });
  const changeOpen = (next: boolean) => {
    if (!next && !mutation.isPending) mutation.reset();
    onOpenChange(next);
  };
  return (
    <Modal description={description} onOpenChange={changeOpen} open={open} title={title}>
      <LiveStatus>{processing || mutation.isPending ? "Checking your email" : ""}</LiveStatus>
      <EmailSource
        busy={mutation.isPending || processing}
        dealId={dealId}
        demoLabel={demoLabel}
        demoVariant={demoVariant}
        error={failure}
        hint={uploadHint}
        kind={kind}
        onSelect={pick}
        title={mutation.isPending || processing ? "Checking your email" : uploadTitle}
      />
      {processing ? (
        <p className="text-pv-note text-pv-muted">
          This can take a minute. You can close this and we'll update the page.
        </p>
      ) : null}
    </Modal>
  );
}
