import { ArrowRight, Clock, Mail, Ticket, Upload } from "lucide-react";

import { TicketPrint } from "~/components/ticket/print";
import { Button } from "~/components/ui/button";
import { Modal } from "~/components/ui/dialog";
import type { ApiFailure } from "~/lib/errors";
const UPLOAD = <Upload aria-hidden className="size-[18px]" />;
const TICKET = <Ticket aria-hidden className="size-[19px]" />;
const MAIL = <Mail aria-hidden className="size-[19px]" />;
export function ReceiptCard({
  busy,
  samplesOnly,
  gmail,
  demo,
  chooseFile,
  onClick,
}: {
  busy: boolean;
  samplesOnly: boolean;
  gmail: boolean;
  demo: boolean;
  chooseFile: () => void;
  onClick: () => void;
}) {
  return (
    <>
      <section className="overflow-hidden rounded-[21px] shadow-[0_5px_18px_#1f23300d] md:rounded-3xl">
        <div className="relative flex min-h-[124px] flex-col justify-center gap-1 overflow-hidden bg-(--app-peacock) py-5 ps-5 pe-[37%] text-(--app-cream) md:min-h-[182px] md:gap-2 md:ps-7 md:pe-[43%]">
          <TicketPrint
            title="Receipt"
            variant="sun"
            className="absolute -end-[4%] bottom-0 aspect-square w-[39%] md:w-[42%]"
          />
          <h2 className="text-[23px] leading-[1.12] font-bold tracking-[-0.02em] md:text-[31px]">
            {samplesOnly ? "Sample receipt" : "Order receipt"}
          </h2>
          <p className="text-[15px] leading-[1.35] font-medium md:text-lg">
            {busy
              ? "Looking for your event, date and seat."
              : samplesOnly
                ? "Use a sample ticket and test money."
                : "Use the original email from Ticketmaster or AXS."}
          </p>
        </div>
        <Button
          attached
          icon={
            busy ? (
              <Clock aria-hidden className="size-5" />
            ) : samplesOnly ? (
              TICKET
            ) : gmail ? (
              MAIL
            ) : (
              UPLOAD
            )
          }
          className="w-full justify-start gap-2.5 rounded-none bg-(--app-pistachio) py-3 text-start text-(--app-peacock) shadow-none disabled:opacity-100 md:min-h-[61px] md:bg-(--app-pistachio) md:px-7 md:text-[19px] md:text-(--app-peacock)"
          disabled={busy || (samplesOnly && !demo)}
          onClick={onClick}
        >
          {busy
            ? "Checking your receipt…"
            : samplesOnly
              ? "Try a sample receipt"
              : gmail
                ? "Choose from Gmail"
                : "Choose an email file"}
          {!busy ? <ArrowRight aria-hidden className="ms-auto size-5 shrink-0" /> : null}
        </Button>
      </section>
      {gmail ? (
        <>
          <div className="text-pv-muted before:bg-pv-line after:bg-pv-line flex items-center gap-3 py-1 text-sm before:h-px before:flex-1 after:h-px after:flex-1 md:py-2">
            or
          </div>
          <Button
            disabled={busy}
            icon={UPLOAD}
            onClick={chooseFile}
            variant="secondary"
            className="md:border-pv-action md:min-h-[190px] md:flex-col md:border-dashed md:py-5"
          >
            <span className="md:hidden">Choose an email file</span>
            <span className="hidden md:block md:text-lg">Drop your .eml file here</span>
            <span className="text-pv-muted hidden font-normal md:block md:text-base">
              Original email, up to 2 MB
            </span>
            <span className="border-pv-line hidden rounded-xl border px-9 py-3 md:block">
              Choose a file
            </span>
          </Button>
        </>
      ) : null}
    </>
  );
}

export function ReceiptError({
  failure,
  onClose,
  samplesOnly,
  openGmail,
  chooseFile,
}: {
  failure: ApiFailure;
  onClose: () => void;
  samplesOnly: boolean;
  openGmail?: (() => void) | undefined;
  chooseFile: () => void;
}) {
  const expired = failure.code === "VERIFICATION_EXPIRED";
  const unsupported = failure.code === "EMAIL_TICKET_UNSUPPORTED";
  const title = expired
    ? "Receipt check expired"
    : unsupported
      ? "Assigned seats only"
      : "Couldn’t verify receipt";
  const message = expired
    ? samplesOnly
      ? "Choose another sample receipt to continue."
      : "Choose the original order email again to continue."
    : failure.message;
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={title} description={message}>
      {unsupported || samplesOnly ? (
        <Button icon={samplesOnly ? TICKET : MAIL} onClick={onClose}>
          Use another receipt
        </Button>
      ) : (
        <>
          {openGmail ? (
            <Button icon={MAIL} onClick={openGmail}>
              Choose from Gmail
            </Button>
          ) : null}
          <Button icon={UPLOAD} variant={openGmail ? "secondary" : "primary"} onClick={chooseFile}>
            Choose an email file
          </Button>
          <p className="text-pv-muted text-center text-[15px]">Original .eml file, up to 2 MB.</p>
        </>
      )}
    </Modal>
  );
}
