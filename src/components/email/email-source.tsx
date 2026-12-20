import { ChevronRight, Mail, Ticket, Upload } from "lucide-react";
import { useRef, useState } from "react";
import type { DragEvent } from "react";
import type { z } from "zod";

import { FileHelp, GmailPicker, SampleReceipt } from "~/components/email/email-choices";
import { ReceiptCard, ReceiptError } from "~/components/email/receipt-card";
import { Button } from "~/components/ui/button";
import { InlineError, Skeleton } from "~/components/ui/status";
import { useDemoAccess, useHealth, useMe } from "~/lib/auth";
import { errorMessage } from "~/lib/errors";
import type { ApiFailure } from "~/lib/errors";
import { api } from "~/lib/queries";
import { cn } from "~/lib/utils";
import { MAX_EML_BYTES } from "~/shared/schemas";
import type { EmailInput, EmailKind } from "~/shared/schemas";

export type EmailPick = z.infer<typeof EmailInput>;

interface EmailSourceProps {
  kind: z.infer<typeof EmailKind>;
  dealId?: string;
  busy: boolean;
  onSelect: (email: EmailPick) => void;
  title: string;
  hint: string;
  demoLabel: string;
  demoVariant?: "match" | "wrong_seat";
  error?: string | null;
  receiptFailure?: ApiFailure | null;
  clearFailure?: () => void;
}

const UPLOAD = <Upload aria-hidden className="size-[18px]" />;
const TICKET = <Ticket aria-hidden className="size-[19px]" />;
const MAIL = <Mail aria-hidden className="size-[19px]" />;

function useEmailPicker({
  kind,
  dealId,
  busy,
  onSelect,
  demoVariant = "match",
  error,
  clearFailure,
}: EmailSourceProps) {
  const health = useHealth();
  const samplesOnly = Boolean(useDemoAccess());
  const { data: me } = useMe();
  const gmail = !samplesOnly && !!me?.gmailConnected;
  const receipt = kind === "listing_receipt";
  const [localError, setLocalError] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [dialog, setDialog] = useState<"sample" | "gmail" | "help" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const pending = busy || demoBusy;
  const shown = localError ?? error;

  function close() {
    clearFailure?.();
    setDialog(null);
  }
  function chooseFile() {
    close();
    input.current?.click();
  }
  function openGmail() {
    clearFailure?.();
    setDialog("gmail");
  }
  function pick(file?: File) {
    if (!file || pending || samplesOnly) return;
    if (!file.size || file.size > MAX_EML_BYTES) {
      setLocalError("Choose the original .eml file, up to 2 MB.");
      return;
    }
    setLocalError(null);
    onSelect({ source: "eml", file });
  }
  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    if (pending || samplesOnly) return;
    if (event.dataTransfer.files.length !== 1) {
      setLocalError("Choose one original email file.");
      return;
    }
    pick(event.dataTransfer.files[0]);
  }
  async function chooseSample() {
    close();
    setDemoBusy(true);
    setLocalError(null);
    try {
      const sample = await api().demo.createSampleEmail({
        kind,
        variant: demoVariant,
        ...(dealId ? { dealId } : {}),
      });
      onSelect({ source: "demo", sampleId: sample.sampleId });
    } catch (failure) {
      setLocalError(errorMessage(failure));
    } finally {
      setDemoBusy(false);
    }
  }
  return {
    gmail,
    samplesOnly,
    demo: Boolean(health.data?.demo),
    health,
    receipt,
    demoBusy,
    dialog,
    setDialog,
    dragging,
    setDragging,
    drop,
    pending,
    shown,
    chooseFile,
    chooseSample,
    pick,
    openGmail,
    close,
    input,
    setLocalError,
  };
}
type Picker = ReturnType<typeof useEmailPicker>;
function EmailFileInput({ picker }: { picker: Picker }) {
  const { receipt, gmail, pending, setDialog, input, pick } = picker;
  const help = (
    <Button
      attached={receipt}
      disabled={pending}
      variant="link"
      className={cn(
        "justify-between px-0 text-[15px]",
        receipt ? "rounded-none border-b border-pv-line" : "justify-start text-pv-action",
      )}
      onClick={() => setDialog("help")}
    >
      {!receipt ? <ChevronRight aria-hidden className="size-[17px]" /> : null}
      How to save an .eml file
      {receipt ? <ChevronRight aria-hidden className="size-[16px]" /> : null}
    </Button>
  );
  return (
    <>
      <div className="flex flex-col">
        {receipt ? (
          <p
            className={cn(
              "text-pv-muted text-[15px] leading-[1.4] md:text-base",
              gmail && "md:hidden",
            )}
          >
            {!gmail ? (
              <span className="hidden md:inline">Drop the original .eml file here</span>
            ) : null}
            <span className="md:hidden">Original .eml file</span>, up to 2 MB. Screenshots and
            forwarded emails won’t work.
          </p>
        ) : null}
        {help}
      </div>
      <input
        ref={input}
        className="hidden"
        type="file"
        accept=".eml,message/rfc822"
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </>
  );
}
export function EmailSource(props: EmailSourceProps) {
  const picker = useEmailPicker(props);
  const { title, hint, busy, demoLabel } = props;
  const { gmail, samplesOnly, demo, receipt, pending, shown } = picker;
  const { setDialog, dragging, setDragging, chooseFile, openGmail } = picker;
  if (!picker.health.data)
    return picker.health.isError ? (
      <InlineError
        message="We couldn’t load the email options."
        onRetry={() => void picker.health.refetch()}
      />
    ) : (
      <Skeleton className="h-32" />
    );
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-[21px]",
        dragging && "outline-2 outline-offset-4 outline-pv-action",
      )}
      onDragLeave={() => setDragging(false)}
      onDragOver={(event) => {
        event.preventDefault();
        if (!pending && !samplesOnly) setDragging(true);
      }}
      onDrop={picker.drop}
    >
      {receipt ? (
        <ReceiptCard
          busy={pending}
          samplesOnly={samplesOnly}
          gmail={gmail}
          demo={demo}
          chooseFile={chooseFile}
          onClick={samplesOnly ? () => setDialog("sample") : gmail ? openGmail : chooseFile}
        />
      ) : !samplesOnly ? (
        <>
          <Button
            variant="secondary"
            disabled={pending}
            icon={UPLOAD}
            className="border-pv-action text-pv-action min-h-[99px] flex-col gap-1.5 border-[1.5px] border-dashed px-3 py-3"
            onClick={chooseFile}
          >
            {title}
            <span className="text-pv-muted text-[15px] font-normal tracking-normal">{hint}</span>
          </Button>
          {gmail ? (
            <Button variant="secondary" disabled={pending} onClick={openGmail}>
              Choose from Gmail {MAIL}
            </Button>
          ) : null}
        </>
      ) : null}
      {shown ? <InlineError message={shown} /> : null}
      {!samplesOnly ? <EmailFileInput picker={picker} /> : null}
      {demo && (!samplesOnly || !receipt) ? (
        <Button
          variant={samplesOnly ? "primary" : "secondary"}
          busy={picker.demoBusy || (samplesOnly && busy)}
          disabled={pending}
          icon={TICKET}
          onClick={receipt ? () => setDialog("sample") : () => void picker.chooseSample()}
        >
          {samplesOnly && busy ? title : demoLabel}
        </Button>
      ) : null}
      <EmailDialogs props={props} picker={picker} />
    </div>
  );
}
function EmailDialogs({ props, picker }: { props: EmailSourceProps; picker: Picker }) {
  const { kind, dealId, onSelect, receiptFailure } = props;
  const { dialog, gmail, close, chooseFile, samplesOnly } = picker;
  return (
    <>
      {dialog === "gmail" && gmail ? (
        <GmailPicker
          kind={kind}
          dealId={dealId}
          chooseFile={chooseFile}
          onClose={close}
          showHelp={() => picker.setDialog("help")}
          onPick={(messageId) => {
            close();
            picker.setLocalError(null);
            onSelect({ source: "gmail", messageId });
          }}
        />
      ) : null}
      {dialog === "help" && !samplesOnly ? (
        <FileHelp onClose={close} chooseFile={chooseFile} receipt={picker.receipt} />
      ) : null}
      {picker.receipt && picker.demo ? (
        <SampleReceipt
          open={dialog === "sample"}
          onClose={close}
          onSample={() => void picker.chooseSample()}
        />
      ) : null}
      {receiptFailure ? (
        <ReceiptError
          failure={receiptFailure}
          onClose={close}
          samplesOnly={samplesOnly}
          openGmail={gmail ? picker.openGmail : undefined}
          chooseFile={chooseFile}
        />
      ) : null}
    </>
  );
}
