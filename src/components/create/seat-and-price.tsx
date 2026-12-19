import { Field } from "@base-ui/react/field";
import { Input } from "@base-ui/react/input";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Check, ShieldCheck, Ticket } from "lucide-react";
import type { z } from "zod";

import { stripColors } from "~/components/ticket/cards";
import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { Button } from "~/components/ui/button";
import { formatEventDate, formatSeatLine, PROVIDER_LABEL } from "~/lib/format";
import { formatDollars, parsePriceInput, PRICE_RANGE_COPY } from "~/lib/money";
import { cn } from "~/lib/utils";
import { priceBreakdown } from "~/shared/deal-status";
import type { procedureSchemas } from "~/shared/schemas";

type Verified = z.infer<typeof procedureSchemas.dealsVerifyListingEmail.output>;

interface SeatChoices {
  seats: Verified["seats"];
  value: number | null;
  onChange: (index: number) => void;
  busy: boolean;
}

function SeatPicker({ seats, value, onChange, busy }: SeatChoices) {
  const first = seats[0];
  if (!first) return null;
  const sharedRow = seats.every((seat) => seat.section === first.section && seat.row === first.row);
  const section = `Section ${first.section}, Row ${first.row}`;
  if (seats.length === 1)
    return (
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-1.5 font-semibold wrap-anywhere">
        <span>{section}</span>
        <span>Seat {first.seat}</span>
      </div>
    );
  return (
    <>
      <p className="font-semibold wrap-anywhere">{sharedRow ? section : "Choose a seat"}</p>
      <RadioGroup
        aria-label={sharedRow ? `Seat in ${section}` : "Seat to list"}
        className={cn("grid gap-2", sharedRow && "grid-cols-2")}
        onValueChange={(next) => onChange(Number(next))}
        value={value === null ? "" : String(value)}
        disabled={busy}
      >
        {seats.map((seat) => (
          <Radio.Root
            key={seat.index}
            disabled={seat.alreadyListed}
            value={String(seat.index)}
            className="pv-focus pv-press flex min-h-11 flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-[11px] border border-current/25 px-2 py-2 text-center font-semibold aria-disabled:cursor-not-allowed aria-disabled:opacity-65 data-checked:border-current data-checked:bg-white data-checked:shadow-[inset_0_0_0_0.5px_currentColor] md:min-h-[51px]"
          >
            {!seat.alreadyListed ? (
              <span className="grid size-[19px] shrink-0 place-items-center rounded-full border border-current">
                <Radio.Indicator className="grid size-full place-items-center rounded-full bg-current">
                  <Check aria-hidden className="size-3.5 text-white" />
                </Radio.Indicator>
              </span>
            ) : null}
            <span className="min-w-0 wrap-anywhere">
              {sharedRow ? `Seat ${seat.seat}` : formatSeatLine(seat)}
            </span>
            {seat.alreadyListed ? <span className="text-sm">Already listed</span> : null}
          </Radio.Root>
        ))}
      </RadioGroup>
    </>
  );
}

export function SeatTicket({
  ticket,
  onReset,
  ...choices
}: SeatChoices & { ticket: Verified["ticket"]; onReset: () => void }) {
  const demo = ticket.provider === "demo";
  const palette = demo
    ? { variant: "star" as const, background: "bg-(--app-royal)", foreground: "text-white" }
    : ticketPalette(ticket.eventName);
  const Icon = demo ? Ticket : ShieldCheck;
  return (
    <div className="flex min-w-0 flex-col gap-3 md:gap-5">
      <div className="overflow-hidden rounded-[21px] shadow-[0_5px_18px_#1f23300d] md:rounded-[22px]">
        <div
          className={cn(
            "relative flex min-h-[100px] flex-col justify-center gap-1 overflow-hidden py-[13px] ps-[17px] pe-[31%] text-sm font-semibold leading-[1.32] tracking-[-0.012em] wrap-anywhere md:min-h-[158px] md:ps-6 md:text-base",
            palette.background,
            palette.foreground,
          )}
        >
          <TicketPrint
            title={ticket.eventName}
            variant={palette.variant}
            className="absolute -end-[6%] top-1/2 aspect-square w-[35%] -translate-y-1/2"
          />
          <p className="mb-0.5 md:mb-4">
            <time dateTime={ticket.eventDate}>
              {formatEventDate(ticket.eventDate).split(", ").slice(1).join(", ")}
            </time>{" "}
            / {PROVIDER_LABEL[ticket.provider]}
          </p>
          <h2 className="text-[22px] leading-[1.14] font-bold tracking-[-0.024em] md:text-[30px]">
            {ticket.eventName}
          </h2>
          {ticket.venue ? <p>{ticket.venue}</p> : null}
        </div>
        <div
          className={cn(
            "flex flex-col gap-2 px-4 py-3 leading-[1.25] tracking-[-0.012em] md:px-6 md:py-[21px] md:text-[17px]",
            stripColors[palette.variant],
          )}
        >
          <SeatPicker {...choices} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 text-sm md:text-base">
        <output
          className={cn(
            "flex items-center gap-1.5 font-semibold",
            demo ? "text-pv-action" : "text-pv-fern",
          )}
        >
          <Icon aria-hidden className="size-4 shrink-0 md:size-[18px]" />
          {demo ? "Demo uses test money" : "Receipt verified"}
        </output>
        <Button
          type="button"
          variant="quiet"
          disabled={choices.busy}
          onClick={onReset}
          className="pv-hit text-pv-ink min-h-0 px-0 text-sm font-semibold decoration-current md:text-base"
        >
          Change receipt
        </Button>
      </div>
      {choices.value === null ? (
        <p className="text-pv-muted text-[15px]">Choose the seat you want to list.</p>
      ) : null}
    </div>
  );
}

export function priceError(raw: string): string | null {
  const parsed = parsePriceInput(raw);
  if (parsed.kind === "invalid")
    return parsed.reason === "range" ? PRICE_RANGE_COPY : "Enter a price like 320 or 316.80.";
  return null;
}

export function PriceField({
  value,
  onChange,
  onBlur,
  error,
  busy,
}: {
  value: string;
  onChange: (next: string) => void;
  onBlur: () => void;
  error: string | null;
  busy: boolean;
}) {
  const parsed = parsePriceInput(value);
  const money = parsed.kind === "ok" ? priceBreakdown(parsed.cents) : null;
  const payout = money ? formatDollars(money.sellerPayoutCents) : null;
  return (
    <Field.Root
      className="max-md:border-pv-line md:bg-pv-peach @container flex flex-col gap-[11px] max-md:border-b max-md:pb-[15px] md:gap-4 md:rounded-[22px] md:px-6 md:py-[21px]"
      invalid={!!error}
    >
      <div className="grid min-h-[98px] grid-cols-[minmax(0,1fr)_44%] gap-3">
        <div className="flex min-w-0 flex-col gap-[6px]">
          <Field.Label className="text-base leading-[1.25] font-semibold tracking-[-0.015em] md:text-[17px]">
            Your price<span className="sr-only"> in US dollars</span>
          </Field.Label>
          <div
            className={cn(
              "flex min-h-[54px] items-center rounded-xl border bg-pv-white px-3 font-bold tracking-[-0.02em] focus-within:ring-2 focus-within:ring-pv-action md:min-h-[65px]",
              error ? "border-(--app-wine)" : "border-pv-line",
              value.length > 6
                ? "text-[clamp(16px,5.5cqw,26px)]"
                : "text-[clamp(18px,7.5cqw,32px)]",
            )}
          >
            <span aria-hidden>$</span>
            <Field.Control
              render={
                <Input
                  autoComplete="off"
                  inputMode="decimal"
                  disabled={busy}
                  onBlur={onBlur}
                  onChange={(event) => onChange(event.target.value.replace(/^\s*\$/, ""))}
                  placeholder="0"
                  value={value}
                />
              }
              className="tracking-inherit placeholder:text-pv-muted min-w-0 flex-1 bg-transparent outline-none"
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col items-end gap-1 text-end">
          <p className="text-base leading-[1.25] font-semibold tracking-[-0.015em] md:text-[17px]">
            You receive
          </p>
          {money && payout ? (
            <>
              <output
                aria-label="You receive"
                className={cn(
                  "font-bold leading-[1.06] tracking-[-0.024em]",
                  payout.length > 7
                    ? "text-[clamp(16px,6.1cqw,30px)]"
                    : "text-[clamp(20px,7.8cqw,32px)]",
                )}
              >
                {payout}
              </output>
              <p className="text-pv-muted text-[14px] leading-[1.3]">
                After a 1% fee of {formatDollars(money.feeCents)}
              </p>
            </>
          ) : (
            <p className="text-pv-muted text-sm">Your price less a 1% fee</p>
          )}
        </div>
      </div>
      <div className="min-h-[2lh] text-[14px] leading-[1.4] md:text-base @max-[345px]:min-h-[3lh]">
        {error ? (
          <Field.Error match className="text-[15px] font-medium text-(--app-wine)">
            {error}
          </Field.Error>
        ) : (
          <p className="text-pv-muted text-[14px] leading-[1.4] md:text-base">
            {money
              ? `At a 30% fee, StubHub would cost ${formatDollars(money.priceCents + money.comparisonFeeCents)}. Your buyer saves ${formatDollars(money.comparisonFeeCents)} here.`
              : "Buyers pay no fee. You pay 1% when the swap completes."}
          </p>
        )}
      </div>
    </Field.Root>
  );
}
