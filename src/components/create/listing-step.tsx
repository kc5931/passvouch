import { Link } from "@tanstack/react-router";
import { Link2, Mail, ShieldCheck, Ticket } from "lucide-react";
import type { ReactNode } from "react";

import { EmailSource } from "~/components/email/email-source";
import type { EmailPick } from "~/components/email/email-source";
import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { Button, buttonStyles } from "~/components/ui/button";
import { Modal } from "~/components/ui/dialog";
import { LiveStatus } from "~/components/ui/status";
import { useDemoAccess } from "~/lib/auth";
import type { ApiFailure } from "~/lib/errors";
import { formatEventDate } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

type TicketDetails = Omit<DealViewT["ticket"], "section" | "row" | "seat">;

export function ListingStep({
  title,
  step,
  children,
}: {
  title: string;
  step: 1 | 2;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative isolate",
        step === 2 &&
          "motion-safe:transition-[opacity,translate] motion-safe:duration-150 motion-safe:ease-pv-out motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0",
      )}
    >
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[141px] bg-(--wallet-backdrop) md:block"
      />
      <div className="mx-auto w-full max-w-[1120px] px-[18px] pt-3 pb-6 md:px-6 md:pt-[41px]">
        <div className="mb-[21px] flex items-center justify-between gap-2 md:mb-[42px] md:text-(--wallet-nav)">
          <h1 className="text-[31px] leading-[1.13] font-bold tracking-[-0.024em] md:text-[42px]">
            {title}
          </h1>
          <span className="bg-pv-recess text-pv-muted shrink-0 rounded-[9px] px-[10px] py-2 text-sm leading-[1.15] font-semibold md:bg-(--wallet-headerbutton) md:text-(--wallet-nav)">
            {step} of 2
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

export const STEP_GRID = "grid grid-cols-1 md:grid-cols-[48%_44%] md:justify-between";

function BeforeListing({ demo }: { demo: ReturnType<typeof useDemoAccess> }) {
  const steps = [
    {
      Icon: ShieldCheck,
      title: "What we check",
      text: demo
        ? "We check the sample event, date and seat."
        : "We verify the event, date and assigned seat.",
    },
    {
      Icon: Ticket,
      title: "After verification",
      text: "Choose a seat and set your price. Each seat gets its own link.",
    },
    {
      Icon: Link2,
      title: "Who can buy",
      text: "Share your link privately or list the ticket in Browse.",
    },
  ];
  return (
    <section className="flex min-w-0 flex-col gap-5 md:gap-7 md:pt-[58px]">
      <h2 className="hidden text-[28px] font-bold tracking-[-0.02em] md:block">Before you list</h2>
      {steps.map(({ Icon, title, text }, index) => (
        <div key={title} className={cn("flex gap-3 md:gap-4", index === 2 && "max-md:hidden")}>
          <div className="bg-pv-peach text-pv-action grid size-[34px] shrink-0 place-items-center rounded-[10px] md:size-[42px]">
            <Icon aria-hidden className="size-5 md:size-[23px]" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="text-[17px] leading-[1.25] font-semibold tracking-[-0.013em] md:text-[19px]">
              {title}
            </h3>
            <p className="text-pv-muted text-[15px] leading-[1.42] md:text-base">
              {text}
              {index === 0 ? (
                <span className="hidden md:inline">
                  {" "}
                  {demo
                    ? "You don’t need a real ticket or receipt."
                    : "Buyers won’t see your receipt."}
                </span>
              ) : null}
            </p>
          </div>
        </div>
      ))}
    </section>
  );
}

export function ReceiptStep({
  busy,
  onSelect,
  failure,
  reset,
  listed,
}: {
  busy: boolean;
  onSelect: (email: EmailPick) => void;
  failure: ApiFailure | null;
  reset: () => void;
  listed?: TicketDetails;
}) {
  const demo = useDemoAccess();
  return (
    <ListingStep title="Sell a ticket" step={1}>
      <LiveStatus>{busy ? "Checking your receipt" : ""}</LiveStatus>
      <p className="mb-4 flex gap-2.5 text-[15px] leading-[1.42] md:hidden">
        <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
        {demo
          ? demo === "shared"
            ? "Use sample receipts only. This demo account is shared."
            : "Use a sample receipt. You don’t need a real ticket."
          : "We only accept assigned seats. Buyers won’t see your receipt."}
      </p>
      <div className={cn(STEP_GRID, "gap-y-6")}>
        <EmailSource
          busy={busy}
          demoLabel="Try a sample receipt"
          receiptFailure={failure}
          clearFailure={failure ? reset : undefined}
          hint="Original .eml file, up to 2 MB"
          kind="listing_receipt"
          onSelect={onSelect}
          title="Choose an email file"
        />
        <BeforeListing demo={demo} />
      </div>
      {listed ? <AlreadyListed ticket={listed} onClose={reset} /> : null}
    </ListingStep>
  );
}

function AlreadyListed({ ticket, onClose }: { ticket: TicketDetails; onClose: () => void }) {
  const palette = ticketPalette(ticket.eventName);
  return (
    <Modal open title="All seats already listed" onOpenChange={(open) => !open && onClose()}>
      <div className="flex items-center gap-3">
        <TicketPrint
          title={ticket.eventName}
          className={cn("size-[58px] shrink-0 rounded-xl", palette.background)}
        />
        <div className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
          <strong className="text-[17px]">{ticket.eventName}</strong>
          <time dateTime={ticket.eventDate} className="text-pv-muted text-[15px]">
            {formatEventDate(ticket.eventDate)}
          </time>
          {ticket.venue ? <p className="text-pv-muted text-[15px]">{ticket.venue}</p> : null}
        </div>
      </div>
      <p className="text-pv-muted">
        Every seat on this receipt already has a listing. Open My swaps to manage your listings or
        choose another receipt.
      </p>
      <Link to="/swaps" className={buttonStyles()}>
        <Ticket aria-hidden className="size-5" />
        Open My swaps
      </Link>
      <Button variant="secondary" icon={<Mail aria-hidden className="size-5" />} onClick={onClose}>
        Use another receipt
      </Button>
    </Modal>
  );
}
