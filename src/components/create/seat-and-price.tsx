import { Field } from "@base-ui/react/field";
import { Input } from "@base-ui/react/input";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";

import { PillGroup } from "~/components/ui/pills";
import { InlineError } from "~/components/ui/status";
import { formatDollars, parsePriceInput, PRICE_RANGE_COPY } from "~/lib/money";
import { cn } from "~/lib/utils";
import {
  DEMO_TRANSFER_WINDOW_SECONDS,
  TRANSFER_WINDOW_PRESETS,
  priceBreakdown,
} from "~/shared/deal-status";

export interface SeatChoice {
  index: number;
  section: string;
  row: string;
  seat: string;
  alreadyListed: boolean;
}

/**
 * One selected radio from the returned seats. The returned `index` is the value, never the
 * position.
 */
export function SeatPicker({
  seats,
  value,
  onChange,
}: {
  seats: readonly SeatChoice[];
  value: number | null;
  onChange: (index: number) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-pv-body font-bold tracking-[-0.02em]">
        Which seat are you selling?
      </legend>
      <RadioGroup
        aria-label="Seat"
        className="flex flex-col gap-2"
        onValueChange={(next) => onChange(Number(next))}
        value={value === null ? "" : String(value)}
      >
        {seats.map((seat) => (
          <Radio.Root
            key={seat.index}
            className={cn(
              "pv-focus pv-press flex min-h-14 items-center justify-between gap-3 rounded-pv-control border-[1.5px] border-pv-edge bg-pv-white px-4 text-start data-[checked]:border-pv-ink data-[checked]:bg-pv-ink data-[checked]:text-pv-paper aria-disabled:opacity-55",
            )}
            disabled={seat.alreadyListed}
            value={String(seat.index)}
          >
            <span className="text-pv-note font-bold [overflow-wrap:anywhere]">
              Section {seat.section}, Row {seat.row}, Seat {seat.seat}
            </span>
            {seat.alreadyListed ? (
              <span className="text-pv-small shrink-0 font-semibold">Already listed</span>
            ) : (
              <Radio.Indicator className="bg-pv-paper text-pv-ink grid size-5 shrink-0 place-items-center rounded-full">
                <Check aria-hidden className="size-3.5" />
              </Radio.Indicator>
            )}
          </Radio.Root>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** Validation text for the price field, or `null` while the entry is fine or unfinished. */
export function priceError(raw: string): string | null {
  const parsed = parsePriceInput(raw);
  if (parsed.kind === "invalid")
    return parsed.reason === "range" ? PRICE_RANGE_COPY : "Enter a price like 320 or 316.80.";
  return null;
}

/** Decimal-pad entry with an external dollar sign and the live comparison under it. */
export function PriceField({
  value,
  onChange,
  onBlur,
  error,
}: {
  value: string;
  onChange: (next: string) => void;
  onBlur: () => void;
  error: string | null;
}) {
  const parsed = parsePriceInput(value);
  const cents = parsed.kind === "ok" ? parsed.cents : null;
  const money = cents === null ? null : priceBreakdown(cents);
  return (
    <Field.Root className="flex flex-col gap-2" invalid={error ? true : undefined}>
      <Field.Label className="text-pv-body font-bold tracking-[-0.02em]">Your price</Field.Label>
      <div className="relative flex items-center">
        <span
          aria-hidden
          className="text-pv-muted pointer-events-none absolute start-5 text-[20px] font-bold"
        >
          $
        </span>
        <Field.Control
          render={
            <Input
              autoComplete="off"
              inputMode="decimal"
              onBlur={onBlur}
              onChange={(event) => onChange(event.target.value)}
              placeholder="320"
              value={value}
            />
          }
          className="pv-focus pv-tnum rounded-pv-control border-pv-edge bg-pv-white placeholder:text-pv-muted aria-[invalid=true]:border-pv-action h-[58px] w-full border-[1.5px] ps-11 pe-5 text-[22px] font-bold tracking-[-0.03em] outline-none"
        />
      </div>
      <Field.Error
        className="text-pv-note text-pv-action font-semibold"
        match={error ? true : undefined}
      >
        {error}
      </Field.Error>
      {money ? (
        <dl className="text-pv-note flex flex-col gap-1">
          <div className="text-pv-muted flex justify-between gap-4">
            <dt>Est. on StubHub</dt>
            <dd className="pv-tnum m-0 font-bold">
              {formatDollars(money.priceCents + money.comparisonFeeCents)}
            </dd>
          </div>
          <div className="text-pv-fern flex justify-between gap-4">
            <dt>Estimated buyer savings</dt>
            <dd className="pv-tnum m-0 font-bold">~{formatDollars(money.comparisonFeeCents)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-pv-muted">Seller fee (1%)</dt>
            <dd className="pv-tnum font-bold">{formatDollars(money.feeCents)}</dd>
          </div>
          <div className="border-pv-line text-pv-body flex justify-between gap-4 border-t pt-2 font-bold">
            <dt>You receive</dt>
            <dd className="pv-tnum m-0">{formatDollars(money.sellerPayoutCents)}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-pv-small text-pv-muted">
          Buyers pay no fee. You pay 1% when the swap completes.
        </p>
      )}
    </Field.Root>
  );
}

/** Seller transfer-window picker: defaults to 2h for private links and 12h for Open Swaps. */
export function TransferWindowField({
  value,
  demo,
  isPublic,
  onChange,
}: {
  value: number;
  demo: boolean;
  isPublic: boolean;
  onChange: (seconds: number) => void;
}) {
  const options = [
    ...(demo ? [{ value: String(DEMO_TRANSFER_WINDOW_SECONDS), label: "2m demo" }] : []),
    ...TRANSFER_WINDOW_PRESETS.map((seconds) => ({
      value: String(seconds),
      label: `${seconds / 3600} hr`,
    })),
  ];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-pv-body font-bold tracking-[-0.02em]">Time to send the ticket</p>
      <PillGroup
        className="self-start"
        label="Time to send the ticket"
        onValueChange={(next) => onChange(Number(next))}
        options={options}
        value={String(value)}
      />
      <p className="text-pv-small text-pv-muted">
        {isPublic
          ? "Open Swaps listings default to 12 hours so you have time to send after someone buys."
          : "Link-only swaps default to 2 hours for live handoffs. Change it anytime before creating."}
      </p>
    </div>
  );
}

/** Handles multi-seat selection or the all-seats-already-listed empty state. */
export function SeatStep({
  seats,
  seatIndex,
  onChange,
}: {
  seats: readonly SeatChoice[];
  seatIndex: number | null;
  onChange: (index: number) => void;
}) {
  const open = seats.filter((seat) => !seat.alreadyListed);
  if (open.length === 0)
    return (
      <div className="flex flex-col items-start gap-3">
        <InlineError message="Every seat on this receipt is already listed." />
        <Link className="text-pv-note font-bold underline underline-offset-4" to="/swaps">
          Go to My Swaps
        </Link>
      </div>
    );
  if (seats.length === 1) return null;
  return <SeatPicker onChange={onChange} seats={seats} value={seatIndex} />;
}
