import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileUp, FlaskConical, Mail } from "lucide-react";
import { useRef, useState } from "react";
import type { DragEvent } from "react";
import type { z } from "zod";

import { Button } from "~/components/ui/button";
import { Modal } from "~/components/ui/dialog";
import { InlineError, Skeleton } from "~/components/ui/status";
import { useDemoMode, useMe } from "~/lib/auth";
import { errorMessage } from "~/lib/errors";
import { formatDeadline, ticketProvider } from "~/lib/format";
import { api } from "~/lib/queries";
import { currentMs } from "~/lib/use-countdown";
import { cn } from "~/lib/utils";
import { MAX_EML_BYTES } from "~/shared/schemas";
import type { EmailInput, EmailKind } from "~/shared/schemas";

export type EmailPick = z.infer<typeof EmailInput>;
type Kind = z.infer<typeof EmailKind>;

interface EmailSourceProps {
  kind: Kind;
  dealId?: string;
  busy: boolean;
  onSelect: (email: EmailPick) => void;
  title: string;
  hint: string;
  /** Sample wording, for example `Try demo receipt`. Shown only when demo access is on. */
  demoLabel: string;
  demoVariant?: "match" | "wrong_seat";
  error?: string | null;
}

/**
 * Original `.eml` file (picked or dropped), Gmail when connected, or a demo sample. Never reads or
 * stores the content.
 */
export function EmailSource({
  kind,
  dealId,
  busy,
  onSelect,
  title,
  hint,
  demoLabel,
  demoVariant = "match",
  error,
}: EmailSourceProps) {
  const demo = useDemoMode();
  const { data: me } = useMe();
  const [localError, setLocalError] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [gmailOpen, setGmailOpen] = useState(false);

  async function chooseSample() {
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

  const shown = localError ?? error ?? null;
  return (
    <div className="flex flex-col gap-3">
      <EmailFile
        kind={kind}
        title={title}
        busy={busy || demoBusy}
        hint={hint}
        onSelect={onSelect}
        setLocalError={setLocalError}
      />{" "}
      <div className="flex flex-col gap-3">
        {me?.gmailConnected ? (
          <>
            <div className="text-pv-muted text-pv-note flex items-center gap-4">
              <span className="bg-pv-line h-px flex-1" />
              or
              <span className="bg-pv-line h-px flex-1" />
            </div>
            <Button
              disabled={busy || demoBusy}
              icon={<Mail aria-hidden className="size-4" />}
              onClick={() => setGmailOpen(true)}
              variant="secondary"
              type="button"
            >
              Choose from Gmail
            </Button>
          </>
        ) : null}
        {demo ? (
          <Button
            busy={demoBusy}
            disabled={busy || demoBusy}
            icon={<FlaskConical aria-hidden className="size-4" />}
            onClick={() => void chooseSample()}
            variant="secondary"
            type="button"
          >
            {demoLabel}
          </Button>
        ) : null}
      </div>
      {shown ? <InlineError message={shown} /> : null}
      {gmailOpen ? (
        <GmailPicker
          dealId={dealId}
          kind={kind}
          onClose={() => setGmailOpen(false)}
          onPick={(messageId) => {
            setGmailOpen(false);
            setLocalError(null);
            onSelect({ source: "gmail", messageId });
          }}
        />
      ) : null}
    </div>
  );
}

function GmailPicker({
  kind,
  dealId,
  onPick,
  onClose,
}: {
  kind: Kind;
  dealId?: string;
  onPick: (messageId: string) => void;
  onClose: () => void;
}) {
  const candidates = useQuery({
    queryKey: ["gmail-candidates", kind, dealId ?? null],
    queryFn: ({ signal }) =>
      api().email.listGmailCandidates({ kind, ...(dealId ? { dealId } : {}) }, { signal }),
    gcTime: 0,
    retry: false,
  });
  return (
    <Modal
      description="Choose the original email from Ticketmaster or AXS."
      onOpenChange={(open) => (open ? null : onClose())}
      open
      title="Your emails"
    >
      {candidates.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {candidates.isError ? (
        <InlineError
          message={errorMessage(candidates.error)}
          onRetry={() => void candidates.refetch()}
        />
      ) : null}
      {candidates.data && candidates.data.items.length === 0 ? (
        <p className="text-pv-note text-pv-muted">
          We couldn't find a matching email. Upload the original file instead.
        </p>
      ) : null}
      <ul className="flex flex-col">
        {candidates.data?.items.map((item) => (
          <li key={item.messageId} className="border-pv-line border-b last:border-b-0">
            <button
              className="pv-focus flex min-h-14 w-full flex-col items-start gap-1 py-3 text-start"
              onClick={() => onPick(item.messageId)}
              type="button"
            >
              <span className="text-pv-note font-bold [overflow-wrap:anywhere]">
                {item.subject}
              </span>
              <span className="text-pv-small text-pv-muted">
                {item.fromName}, {ticketProvider(item.provider)}
              </span>
              <time dateTime={item.receivedAt} className="text-pv-small text-pv-muted">
                {formatDeadline(item.receivedAt, currentMs())}
              </time>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function EmailFile({
  kind,
  busy,
  title,
  hint,
  onSelect,
  setLocalError,
}: Pick<EmailSourceProps, "kind" | "busy" | "title" | "hint" | "onSelect"> & {
  setLocalError: (message: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function pick(file: File | undefined) {
    if (!file) return;
    if (file.size === 0 || file.size > MAX_EML_BYTES) {
      setLocalError("We couldn't read that email file. Choose the original file from your inbox.");
      return;
    }
    setLocalError(null);
    onSelect({ source: "eml", file });
  }

  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    if (event.dataTransfer.files.length !== 1) {
      setLocalError("Choose one original email file.");
      return;
    }
    pick(event.dataTransfer.files[0]);
  }

  return (
    <>
      {" "}
      <button
        aria-describedby="email-source-hint"
        className={cn(
          "pv-focus flex min-h-[148px] w-full flex-col items-center justify-center gap-2 rounded-pv-control border-[1.5px] border-dashed border-pv-edge bg-pv-paper px-6 py-6 text-center transition-colors duration-150 hover:bg-pv-peach/40 motion-reduce:transition-none disabled:opacity-60",
          dragging && "border-pv-action bg-pv-peach/60",
        )}
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragLeave={() => setDragging(false)}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDrop={drop}
        type="button"
      >
        <FileUp aria-hidden className="text-pv-action size-7" />
        <span className="text-pv-body font-bold tracking-[-0.02em]">{title}</span>
        <span className="text-pv-note text-pv-muted" id="email-source-hint">
          {hint}
        </span>
        {kind === "listing_receipt" ? (
          <span className="rounded-pv-control bg-pv-white border-pv-edge text-pv-note border px-5 py-3 font-semibold">
            Choose a file
          </span>
        ) : null}
      </button>
      <details className="group text-pv-note text-pv-muted">
        <summary className="pv-focus flex cursor-pointer list-none items-center gap-1.5 py-3 font-semibold [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none"
          />
          How to download an .eml file
        </summary>
        <p className="ps-5.5">
          Open the original message on a computer. In Gmail, choose More, then Download message. In
          Apple Mail, choose File, Save As, then Raw Message Source. Forwarded emails and
          screenshots won't work.
        </p>
      </details>
      <input
        ref={inputRef}
        accept=".eml,message/rfc822"
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = "";
        }}
        tabIndex={-1}
        type="file"
      />
    </>
  );
}
