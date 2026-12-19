import { Dialog } from "@base-ui/react/dialog";
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowUpRight, X } from "lucide-react";
import { createContext, useContext, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { DealActions } from "~/components/deal/use-deal-actions";
import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { buttonStyles } from "~/components/ui/button";
import { backdropMotion, sheetMotion } from "~/components/ui/dialog";
import { formatEventDate, PROVIDER_LABEL } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { DealViewT } from "~/shared/schemas";

export interface TrackerProps {
  deal: DealViewT;
  actions: DealActions;
  reconnecting: boolean;
}

export const bodyText = "text-pv-muted text-[16px] font-[460] leading-[1.43] text-pretty";
export const noteText = "text-pv-muted text-[15px] font-[460] leading-[1.43] text-pretty";
export const sectionTitle = "text-[18px] font-[660] leading-[1.25] tracking-[-0.016em]";
export const divider = "border-pv-line border-t pt-4";
export const textAction =
  "pv-hit min-h-0 text-[15px] leading-[1.38] font-[590] text-pv-ink underline underline-offset-4";
export const destructive = "text-(--app-wine)";

export function Heading({ children, success }: { children: ReactNode; success?: ReactNode }) {
  return (
    <Dialog.Title className="flex items-center gap-2.5 text-[26px] leading-[1.13] font-[685] tracking-[-0.016em] text-balance md:text-[29px]">
      {success}
      {children}
    </Dialog.Title>
  );
}

type SheetProps = {
  deal: DealViewT;
  children: ReactNode;
  label?: string;
  confirmTitle?: string;
  header?: ReactNode;
  onBack?: () => void;
  reconnecting?: boolean;
};

function TicketHeader({ deal, label }: Pick<SheetProps, "deal" | "label">) {
  const { ticket, viewerRole, money } = deal;
  const { background, foreground, variant } = ticketPalette(ticket.eventName);
  const role = viewerRole === "seller" ? "Selling" : "Buying";
  return (
    <header
      className={cn(
        "relative min-h-[142px] overflow-hidden px-5 pt-5 pb-[11px] md:min-h-[159px] md:px-[30px] md:pt-[26px] md:pb-2",
        background,
        foreground,
      )}
    >
      <TicketPrint
        title={ticket.eventName}
        variant={variant}
        className="absolute -end-7 -bottom-[30px] size-[min(137px,35vw)] rounded-full md:size-[169px]"
      />
      <div className="relative max-w-[calc(100%_-_min(105px,26vw))] text-[15px] leading-[1.4] md:max-w-[325px]">
        <p className="font-[650]">{label ?? `${role} / ${formatDollars(money.priceCents)} held`}</p>
        <p className="mt-[13px] text-[24px] leading-[1.17] font-bold tracking-[-0.045em] md:mt-5 md:text-[30px]">
          {ticket.eventName}
        </p>
        <p className="mt-[5px] font-semibold">
          <time dateTime={ticket.eventDate}>{formatEventDate(ticket.eventDate)}</time>
          {ticket.venue ? <span className="block">{ticket.venue}</span> : null}
        </p>
      </div>
    </header>
  );
}

function TicketSummary({ deal }: { deal: DealViewT }) {
  const { ticket } = deal;
  const { background, variant } = ticketPalette(ticket.eventName);
  return (
    <div className="flex items-center gap-[13px]">
      <TicketPrint
        title={ticket.eventName}
        variant={variant}
        className={cn("size-[60px] shrink-0 rounded-xl", background)}
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-xl leading-[1.18] font-[665] tracking-[-0.02em]">{ticket.eventName}</p>
        <p className="text-pv-muted text-[14px]">
          {formatEventDate(ticket.eventDate).split(", ").slice(1).join(", ")}
          {ticket.venue ? ` / ${ticket.venue}` : ""}
        </p>
      </div>
    </div>
  );
}

type BackHandler = (() => void) | undefined;
const SheetBack = createContext<{ current: BackHandler } | null>(null);

export function DealDialog({
  children,
  visitor = false,
}: {
  children: ReactNode;
  visitor?: boolean;
}) {
  const router = useRouter();
  const back = useRef<BackHandler>(undefined);
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root
      defaultOpen
      onOpenChange={(open, details) => {
        if (open || !back.current) return;
        details.cancel();
        back.current();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) void router.navigate({ to: visitor ? "/browse" : "/swaps" });
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          className={cn(
            backdropMotion,
            "fixed inset-0 z-40 bg-[#10101b99] backdrop-blur-[4px] [[data-doop-theme=dark]_&]:bg-[#030407b0]",
          )}
        />
        <Dialog.Popup
          ref={popup}
          initialFocus={popup}
          className={cn(
            sheetMotion,
            "text-pv-ink fixed inset-x-0 bottom-0 z-50 max-h-[calc(100dvh-16px)] overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-[24px] bg-(--app-panel) text-[16px] leading-[1.43] tracking-[-0.006em] [overflow-wrap:anywhere] shadow-[0_24px_44px_#00000026] outline-none md:inset-auto md:start-1/2 md:top-1/2 md:max-h-[94dvh] md:w-[510px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[26px]",
          )}
        >
          <SheetBack.Provider value={back}>{children}</SheetBack.Provider>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function DealSheet({
  deal,
  children,
  label,
  confirmTitle,
  header,
  onBack,
  reconnecting,
}: SheetProps) {
  const backRef = useContext(SheetBack);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!backRef) throw new Error("DealSheet requires DealDialog");
    backRef.current = onBack;
    return () => {
      backRef.current = undefined;
    };
  }, [backRef, onBack]);
  useLayoutEffect(() => {
    const panel = content.current?.parentElement;
    if (!panel) return;
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={content}>
      <Dialog.Close
        aria-label="Close"
        className={cn(
          "pv-focus pv-press absolute after:absolute after:-inset-1 z-10 grid size-9 place-items-center rounded-full bg-(--app-cream) text-(--app-brick) hover:brightness-95",
          confirmTitle ? "end-[21px] top-[21px] md:end-[30px] md:top-[25px]" : "end-3.5 top-3.5",
        )}
      >
        <X aria-hidden className="size-[19px]" strokeWidth={1.8} />
      </Dialog.Close>
      {confirmTitle ? null : (header ?? <TicketHeader deal={deal} label={label} />)}
      <div className="pb-safe-or-8.5 flex flex-col gap-[18px] px-[21px] pt-[21px] md:px-[30px] md:pt-[25px] md:pb-[26px]">
        {confirmTitle ? (
          <>
            <div className="flex min-h-9 items-center pe-11">
              <Heading>{confirmTitle}</Heading>
            </div>
            <TicketSummary deal={deal} />
          </>
        ) : null}
        {reconnecting ? <output className={noteText}>Reconnecting to your swap…</output> : null}
        {children}
      </div>
    </div>
  );
}

const PROVIDER_URL = {
  ticketmaster: "https://www.ticketmaster.com/",
  axs: "https://www.axs.com/",
  demo: null,
};

export function ProviderLink({
  provider,
  primary,
}: {
  primary?: boolean;
  provider: DealViewT["ticket"]["provider"];
}) {
  const href = PROVIDER_URL[provider];
  if (!href) return null;
  return (
    <a
      className={buttonStyles(primary ? "primary" : "secondary")}
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      Open {PROVIDER_LABEL[provider]}
      <ArrowUpRight aria-hidden className="size-[18px]" />
    </a>
  );
}

export function SwapsLink() {
  return (
    <Link className={buttonStyles("quiet", cn(textAction, "self-center"))} to="/swaps">
      My swaps
    </Link>
  );
}
