import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileText, Mail, Ticket, Upload } from "lucide-react";
import { Temporal } from "temporal-polyfill";
import type { z } from "zod";

import { TicketPrint } from "~/components/ticket/print";
import { Button } from "~/components/ui/button";
import { Modal } from "~/components/ui/dialog";
import { Skeleton } from "~/components/ui/status";
import { useDemoAccess, useViewerId } from "~/lib/auth";
import { ticketProvider } from "~/lib/format";
import { api } from "~/lib/queries";
import type { EmailKind } from "~/shared/schemas";

const NOTE = "text-pv-muted text-[15px] leading-[1.4] md:text-base";
const UPLOAD = <Upload aria-hidden className="size-[18px]" />;

interface PickerActions {
  onClose: () => void;
  chooseFile: () => void;
}

export function FileHelp({ onClose, chooseFile, receipt }: PickerActions & { receipt: boolean }) {
  return (
    <Modal
      open
      title="Save an .eml file"
      onOpenChange={(open) => !open && onClose()}
      description={
        receipt
          ? "On a computer, open the original order email from Ticketmaster or AXS."
          : "On a computer, open the original email confirming the ticket was accepted."
      }
    >
      <div className="flex gap-3">
        <Mail aria-hidden className="mt-1 size-5 shrink-0" />
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-semibold">Gmail</h3>
          <p className={NOTE}>Open More in the message, then choose Download message.</p>
        </div>
      </div>
      <div className="flex gap-3">
        <FileText aria-hidden className="mt-1 size-5 shrink-0" />
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-semibold">Apple Mail</h3>
          <p className={NOTE}>Choose File, then Save As. Set the format to Raw Message Source.</p>
        </div>
      </div>
      <p className={NOTE}>
        Choose the saved .eml file, up to 2 MB. Forwarded emails and screenshots won’t work.
      </p>
      <Button icon={UPLOAD} onClick={chooseFile}>
        Choose an email file
      </Button>
    </Modal>
  );
}

export function SampleReceipt({
  open,
  onClose,
  onSample,
}: {
  onClose: () => void;
  open: boolean;
  onSample: () => void;
}) {
  const access = useDemoAccess();
  return (
    <Modal open={open} title="Try a sample receipt" onOpenChange={(next) => !next && onClose()}>
      <div className="relative flex min-h-28 flex-col justify-center overflow-hidden rounded-[21px] bg-(--app-royal) p-5 text-(--app-sky)">
        <TicketPrint
          title="Sample ticket"
          variant="star"
          className="absolute -end-3 top-1/2 aspect-square w-[38%] -translate-y-1/2"
        />
        <p className="max-w-[65%] text-[23px] leading-[1.1] font-bold tracking-[-0.02em]">
          Sample ticket
        </p>
        <p className="mt-1 max-w-[65%] font-medium">Demo event</p>
      </div>
      <p className="text-pv-muted">
        {access === "shared"
          ? "Use a sample ticket and test money. You can switch between buyer and seller in your account."
          : "Use a sample ticket and test funds. Open the listing in another browser with a second test account to try buying it."}
      </p>
      <Button icon={<Ticket aria-hidden className="size-5" />} onClick={onSample}>
        Use sample receipt
      </Button>
    </Modal>
  );
}

interface GmailProps extends PickerActions {
  kind: z.infer<typeof EmailKind>;
  dealId?: string;
  onPick: (messageId: string) => void;
  showHelp: () => void;
}

export function GmailPicker({ kind, dealId, onPick, onClose, chooseFile, showHelp }: GmailProps) {
  const viewer = useViewerId();
  const candidates = useQuery({
    queryKey: ["gmail-candidates", viewer, kind, dealId ?? null],
    queryFn: ({ signal }) =>
      api().email.listGmailCandidates({ kind, ...(dealId ? { dealId } : {}) }, { signal }),
    gcTime: 0,
    retry: false,
  });
  const receipt = kind === "listing_receipt";
  const empty = candidates.data?.items.length === 0;
  const unavailable = candidates.isError || empty;
  const subject = receipt ? "order" : "acceptance";
  const title = candidates.isError
    ? "Couldn’t load Gmail"
    : empty
      ? receipt
        ? "No receipts found"
        : "No emails found"
      : "Choose from Gmail";
  const description = candidates.isError
    ? "We couldn’t load your messages. Try again or use the original email file."
    : empty
      ? `We couldn’t find a Ticketmaster or AXS ${subject} email in Gmail.`
      : receipt
        ? "Select the original order email so we can check the event and seat."
        : "Select the original email confirming the buyer accepted the ticket.";
  return (
    <Modal open title={title} onOpenChange={(open) => !open && onClose()} description={description}>
      {candidates.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {unavailable ? (
        <div className="flex gap-3">
          <FileText aria-hidden className="mt-1 size-5 shrink-0" />
          <div className="flex flex-col gap-1">
            <h3 className="text-lg font-semibold">Continue on a computer</h3>
            <p className={NOTE}>
              In Gmail, open the {subject} email and choose More, then Download message. Sign in to
              PassVouch on that computer and upload the .eml file under{" "}
              {receipt ? "Sell" : "My swaps"}.
            </p>
          </div>
        </div>
      ) : (
        <ul className="divide-pv-line flex flex-col divide-y">
          {candidates.data?.items.map((item) => (
            <li key={item.messageId}>
              <button
                className="pv-focus pv-press hover:text-pv-action flex w-full items-center gap-3 py-4 text-start"
                onClick={() => onPick(item.messageId)}
                type="button"
              >
                <span className="flex min-w-0 grow flex-col gap-1">
                  <span className="text-pv-muted flex flex-wrap justify-between gap-2 text-[15px]">
                    <span>{ticketProvider(item.provider)}</span>
                    <time dateTime={item.receivedAt}>
                      {Temporal.Instant.from(item.receivedAt).toLocaleString("en-US", {
                        dateStyle: "medium",
                      })}
                    </time>
                  </span>
                  <span className="text-[17px] font-semibold wrap-anywhere">
                    {item.subject || item.fromName}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {candidates.isError ? (
        <Button busy={candidates.isFetching} onClick={() => void candidates.refetch()}>
          Retry Gmail
        </Button>
      ) : null}
      <Button variant={empty ? "primary" : "secondary"} icon={UPLOAD} onClick={chooseFile}>
        {unavailable ? "Choose an email file" : "Use an email file instead"}
      </Button>
      {unavailable ? (
        <Button variant="quiet" onClick={showHelp}>
          How to save an .eml file
        </Button>
      ) : null}
    </Modal>
  );
}
