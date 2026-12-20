import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, Link2, Plus, Search, ShieldCheck, Ticket } from "lucide-react";

import { HelpButton, SELL_STYLE } from "~/components/home/help";
import { SELLER_FEE } from "~/components/home/sections";
import { HomeTicket, OtherTicket } from "~/components/home/tickets";
import { TicketPrint } from "~/components/ticket/print";
import { buttonStyles } from "~/components/ui/button";
import { useDemoAccess } from "~/lib/auth";
import { ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import { priceBreakdown } from "~/shared/deal-status";
import type { DealSummaryT } from "~/shared/schemas";

type TicketInfo = DealSummaryT["ticket"];
const HEADING =
  "text-[clamp(26px,7.95vw,31px)] leading-[1.13] tracking-[-0.024em] font-[700] md:text-[44px]";
const SECTION_HEADING = "text-[22px] font-[700] leading-[1.13] tracking-[-0.02em] md:text-[28px]";
const NAV =
  "pv-hit pv-press pv-focus relative inline-flex items-center gap-1.5 rounded-pv-control font-[630]";

function Guide({ ticket }: { ticket?: TicketInfo }) {
  const access = useDemoAccess();
  const provider = ticket?.provider === "demo" ? null : ticket && ticketProvider(ticket.provider);
  const steps = ticket
    ? [
        [
          "Review the ticket",
          provider
            ? "We checked the event and seat in the seller’s original receipt."
            : "Check the date, seat and price of the sample ticket.",
        ],
        [
          "Reserve the seat",
          provider
            ? `We hold your payment while the seller sends the ticket to your ${provider} account.`
            : "We hold your demo payment while the seller marks the sample ticket sent.",
        ],
        [
          "Check the transfer",
          provider
            ? `Match the seat in ${provider} before you accept it. Confirm here to pay the seller.`
            : "Check the sample seat in your swap before you release the test funds.",
        ],
      ]
    : access === "personal"
      ? [
          ["List a sample ticket", "Use a sample receipt to set a price and create a link."],
          [
            "Try buying the ticket",
            "Open the link in another browser and pay with a second test account.",
          ],
          [
            "Check the transfer",
            "Mark the ticket sent as the seller. Confirm the seat as the buyer to release the test funds.",
          ],
        ]
      : access === "shared"
        ? [
            ["Use a sample receipt", "Choose Sell as Sam and list a sample ticket."],
            ["Try buying the ticket", "Switch to Bea in Account and pay with demo funds."],
            [
              "Check the transfer",
              "Mark the ticket sent as Sam, then switch back to Bea to confirm the seat.",
            ],
          ]
        : [
            ["Verify your receipt", "We check the event and seat in your original purchase email."],
            ["Share your link", "Send it privately or list your ticket here."],
            [
              "Transfer your ticket",
              "Send the ticket in Ticketmaster or AXS. The buyer checks the seat before you get paid.",
            ],
          ];
  const icons = [Ticket, Link2, ShieldCheck];
  return (
    <section className="flex flex-col gap-[18px] md:gap-7">
      <h2 className={SECTION_HEADING}>{ticket ? "How buying works" : "How swaps work"}</h2>
      {steps.map(([title, body], index) => {
        const Icon = icons[index] ?? Ticket;
        return (
          <div key={title} className="flex gap-3">
            <Icon aria-hidden className="mt-0.5 size-[22px] shrink-0 md:text-(--wallet-primary)" />
            <div className="flex flex-col gap-1">
              <h3 className="text-[17px] leading-[1.3] font-[660] tracking-[-0.016em] md:text-[19px]">
                {title}
              </h3>
              <p className="text-pv-muted text-[15px] leading-[1.38] text-pretty md:text-base">
                {body}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function EmptyListings() {
  const access = useDemoAccess();
  const { priceCents, feeCents, sellerPayoutCents } = priceBreakdown(32_000);
  return (
    <div className="grid items-start gap-6 pt-3 md:grid-cols-[1fr_44%] md:gap-x-[9%] md:gap-y-9 md:pt-[70px]">
      <div className="flex flex-col gap-[11px]">
        <h1 className={HEADING}>No tickets listed yet</h1>
        <p className="text-pv-muted max-w-[46ch] leading-[1.38] font-[480] text-pretty md:text-[19px]">
          {access
            ? "Try listing a sample ticket and buying it with test money."
            : "List a ticket for another fan or share a private link with someone you know."}
        </p>
      </div>
      <div className="flex flex-col gap-3 md:col-start-2 md:row-span-2 md:row-start-1 md:gap-4">
        <div className="relative isolate overflow-hidden rounded-[22px] bg-(--app-salmon) p-5 text-(--app-carbon) md:rounded-[27px] md:p-7">
          <TicketPrint
            title="Example sale"
            variant="flower"
            className="absolute -end-[4%] -top-[10%] -z-10 w-[35%]"
          />
          <h2 className="font-[640] md:text-[19px]">Example sale</h2>
          <p className="mt-2 text-[44px] leading-[1.1] font-[685] tracking-[-0.024em] md:text-[54px]">
            {formatDollars(priceCents)}
          </p>
          <div className="mt-6 flex justify-between text-[15px] font-[535] md:mt-12 md:text-lg">
            <span>{SELLER_FEE}</span> −{formatDollars(feeCents)}
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-dashed border-current/25 pt-2 text-[17px] font-[675] md:text-[21px]">
            <span>You get</span>
            <span className="text-2xl md:text-[31px]">{formatDollars(sellerPayoutCents)}</span>
          </div>
        </div>
        <Link to="/create" className={buttonStyles("primary")}>
          <Plus aria-hidden className="size-5" />
          Sell a ticket
        </Link>
        <p className="text-pv-muted hidden text-center md:block">Buyers pay the price you set.</p>
      </div>
      <Guide />
    </div>
  );
}

function HowSummary({ demo }: { demo: boolean }) {
  const access = useDemoAccess();
  return (
    <HelpButton
      topic="how"
      className="md:text-pv-action mt-6 flex w-full items-center gap-4 rounded-[18px] text-start md:mt-[25px] md:bg-(--app-glass) md:px-[26px] md:py-[21px]"
    >
      <span className="flex flex-1 flex-col gap-[7px]">
        <span className="flex items-center gap-2 text-[17px] font-[650] tracking-[-0.016em] md:text-[21px]">
          <ShieldCheck aria-hidden className="size-[21px]" />
          How swaps work
          <ChevronRight aria-hidden className="ms-auto size-[17px] md:hidden" />
        </span>
        <span className="text-pv-muted text-[15px] leading-[1.38] text-pretty md:text-[17px] md:text-inherit">
          {demo ? (
            access === "shared" ? (
              "Use sample tickets and test money. Switch between buyer and seller in Account to try both sides of a swap."
            ) : (
              "Use sample tickets and test funds. Try both sides of a swap with two test accounts."
            )
          ) : (
            <>
              We check the event and seat in the seller’s receipt.{" "}
              <br className="hidden md:inline" />
              You check the transfer before we pay the seller.
            </>
          )}
        </span>
      </span>
      <span className="hidden items-center gap-1.5 font-[630] md:flex">
        See the steps <ArrowRight aria-hidden className="size-4" />
      </span>
    </HelpButton>
  );
}
function HomeSearch() {
  const navigate = useNavigate();
  return (
    <search className="hidden w-[40%] max-w-[422px] md:block">
      <form
        action="/browse"
        onSubmit={(event) => {
          event.preventDefault();
          const query = new FormData(event.currentTarget).get("q");
          const q = typeof query === "string" ? query.trim() : "";
          void navigate({ to: "/browse", search: q ? { q } : {} });
        }}
        className="bg-pv-white text-pv-ink flex h-14 w-full items-center gap-3 rounded-[13px] px-4 focus-within:ring-2 focus-within:ring-(--wallet-sale)"
      >
        <Search aria-hidden className="text-pv-muted size-5 shrink-0" />
        <input
          name="q"
          type="search"
          aria-label="Search events, venues or sections"
          placeholder="Search events, venues or sections"
          maxLength={120}
          className="placeholder:text-pv-muted h-full min-w-0 flex-1 bg-transparent outline-none"
        />
      </form>
    </search>
  );
}

export function Preview({ items }: { items: DealSummaryT[] }) {
  const [first, second, third] = items;
  if (!first) return <EmptyListings />;
  return (
    <>
      <div
        className={cn(
          "flex items-center justify-between gap-6 pt-[11px]",
          second ? "md:pt-[35px]" : "md:pt-[62px]",
          second && "md:text-(--wallet-nav)",
        )}
      >
        <div className="flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className={HEADING}>Find tickets</h1>
            <Link
              to="/create"
              className={buttonStyles(
                "primary",
                cn(SELL_STYLE, "md:hidden max-[360px]:px-2.5 max-[360px]:text-sm"),
              )}
            >
              <Plus aria-hidden className="size-[18px]" />
              Sell a ticket
            </Link>
          </div>
          <p
            className={cn(
              "mt-2 leading-[1.38] font-[480] md:text-[19px]",
              "text-pv-muted",
              second && "md:text-(--wallet-subdued)",
            )}
          >
            Buy directly from fans with no buyer fees.
          </p>
        </div>
        {second ? <HomeSearch /> : null}
      </div>
      <div
        className={cn(
          "mt-[18px] grid gap-[13px] md:mt-[28px] md:grid-cols-2 md:gap-[22px]",
          !second && "md:mt-9 md:gap-x-[6.5%] md:gap-y-[18px] md:grid-cols-[49%_1fr]",
        )}
      >
        <HomeTicket deal={first} />
        {second ? (
          <HomeTicket deal={second} second />
        ) : (
          <>
            <Link className={buttonStyles("secondary", "w-full")} to="/browse">
              <Search aria-hidden className="size-[18px]" /> Browse all tickets
            </Link>
            <div className="mt-3 md:col-start-2 md:row-span-2 md:row-start-1 md:mt-0">
              <Guide ticket={first.ticket} />
            </div>
          </>
        )}
      </div>
      {third ? (
        <section className="mt-2.5 md:mt-9">
          <div className="hidden items-center justify-between md:mb-2.5 md:flex">
            <h2 className={SECTION_HEADING}>Also listed</h2>
            <Link className={NAV} to="/browse">
              Browse all tickets
              <ArrowRight aria-hidden className="size-[18px]" />
            </Link>
          </div>
          <OtherTicket deal={third} />
        </section>
      ) : null}
      {second ? (
        <Link
          className={buttonStyles("secondary", cn("mt-3 w-full", third && "md:hidden"))}
          to="/browse"
        >
          <Search aria-hidden className="size-[18px]" /> Browse all tickets
        </Link>
      ) : null}
      {second ? <HowSummary demo={items.every((item) => item.ticket.provider === "demo")} /> : null}
    </>
  );
}
