import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { z } from "zod";

import { PriceField, priceError, SeatPicker } from "~/components/create/seat-and-price";
import { ShareState } from "~/components/create/share-state";
import { EmailSource } from "~/components/email/email-source";
import type { EmailPick } from "~/components/email/email-source";
import { Pass } from "~/components/ticket/pass";
import type { PassTicket } from "~/components/ticket/pass";
import { Button } from "~/components/ui/button";
import { InlineError, LiveStatus, Skeleton } from "~/components/ui/status";
import { LabeledSwitch } from "~/components/ui/switch";
import { failureData, toApiFailure } from "~/lib/errors";
import { formatEventDate, pluralize } from "~/lib/format";
import { parsePriceInput } from "~/lib/money";
import { api, keys, PUBLIC_PREFIX } from "~/lib/queries";
import type { procedureSchemas, DealViewT } from "~/shared/schemas";

type Verified = z.infer<typeof procedureSchemas.dealsVerifyListingEmail.output>;

const EXAMPLE: PassTicket = {
  provider: "ticketmaster",
  eventName: "Clairo: Charm Tour",
  eventDate: "2027-06-19",
  venue: "Madison Square Garden, New York",
  section: "112",
  row: "14",
  seat: "7",
};

function useListingVerification() {
  const [verified, setVerified] = useState<Verified | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seatIndex, setSeatIndex] = useState<number | null>(null);
  const attempt = useRef(0);

  async function verify(email: EmailPick) {
    const mine = ++attempt.current;
    setVerifying(true);
    setError(null);
    setVerified(null);
    setSeatIndex(null);
    try {
      const result = await api().deals.verifyListingEmail({ email });
      if (mine !== attempt.current) return;
      setVerified(result);
      const open = result.seats.filter((seat) => !seat.alreadyListed);
      if (open.length === 1 && open[0]) setSeatIndex(open[0].index);
    } catch (failure) {
      if (mine === attempt.current) setError(toApiFailure(failure).message);
    } finally {
      if (mine === attempt.current) setVerifying(false);
    }
  }

  /** Clears the check and makes any response still in flight stale. */
  function reset(message?: string) {
    attempt.current += 1;
    setVerified(null);
    setVerifying(false);
    setSeatIndex(null);
    setError(message ?? null);
  }

  return { verified, verifying, error, seatIndex, setSeatIndex, verify, reset };
}

export function ListingFlow() {
  const queryClient = useQueryClient();
  const check = useListingVerification();
  const [created, setCreated] = useState<{ deal: DealViewT; shareUrl: string } | null>(null);
  const submitted = useRef(false);

  const create = useMutation({
    mutationFn: (input: {
      verificationId: Verified["verificationId"];
      seatIndex: number;
      priceCents: number;
      isPublic: boolean;
    }) => api().deals.create(input),
    onSuccess: (result) => {
      queryClient.setQueryData(keys.deal(result.deal.id), result.deal);
      void queryClient.invalidateQueries({ queryKey: keys.mineAll });
      void queryClient.invalidateQueries({ queryKey: [PUBLIC_PREFIX, "deals"] });
      setCreated(result);
    },
    onError: (failure) => {
      submitted.current = false;
      if (toApiFailure(failure).code === "VERIFICATION_EXPIRED") check.reset();
    },
  });

  const form = useForm({
    defaultValues: { price: "", isPublic: false },
    onSubmit: ({ value }) => {
      const parsed = parsePriceInput(value.price);
      const { verified, seatIndex } = check;
      if (parsed.kind !== "ok" || !verified || seatIndex === null || submitted.current) return;
      submitted.current = true;
      create.mutate({
        verificationId: verified.verificationId,
        seatIndex,
        priceCents: parsed.cents,
        isPublic: value.isPublic,
      });
    },
  });
  const price = useStore(form.store, (state) => state.values.price);
  const isPublic = useStore(form.store, (state) => state.values.isPublic);

  if (created) return <ShareState deal={created.deal} shareUrl={created.shareUrl} />;

  const parsed = parsePriceInput(price);
  const seat = check.verified?.seats.find((option) => option.index === check.seatIndex);
  const ready = parsed.kind === "ok" && check.verified !== null && seat !== undefined;
  const previewTicket: PassTicket | null =
    check.verified === null
      ? null
      : {
          ...check.verified.ticket,
          section: seat?.section ?? "-",
          row: seat?.row ?? "-",
          seat: seat?.seat ?? "-",
        };

  const failure = create.isError ? toApiFailure(create.error) : null;
  const existing = failure ? failureData(failure, "SEAT_ALREADY_LISTED") : null;

  return (
    <form
      className="pv-container"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void form.handleSubmit();
      }}
    >
      <div className="grid gap-8 @[900px]:grid-cols-[minmax(0,448px)_minmax(0,458px)] @[900px]:justify-center @[900px]:gap-x-[clamp(40px,8vw,124px)] @[900px]:gap-y-6">
        <div className="flex flex-col gap-8 @[900px]:col-start-1 @[900px]:row-start-1">
          <div className="flex flex-col gap-3">
            <h1 className="text-[40px] leading-[1.05] font-extrabold tracking-[-0.055em] text-balance md:text-[52px]">
              Sell a ticket
            </h1>
            <p className="text-pv-lead text-pv-muted">
              Upload your original receipt. We check it and list one seat.
            </p>
          </div>
          <LiveStatus>
            {check.verifying ? "Checking your receipt" : check.verified ? "Receipt checked" : ""}
          </LiveStatus>
          <ReceiptStep check={check} />
          {check.verified ? <SeatStep check={check} /> : null}
          {check.verified && seat ? (
            <form.Field
              name="price"
              validators={{
                onBlur: ({ value }) => priceError(value),
                onChange: ({ value }) => priceError(value),
              }}
            >
              {(field) => (
                <PriceField
                  error={field.state.meta.errors.map(String).find(Boolean) ?? null}
                  onBlur={field.handleBlur}
                  onChange={field.handleChange}
                  value={field.state.value}
                />
              )}
            </form.Field>
          ) : null}
          <LabeledSwitch
            checked={isPublic}
            description={
              isPublic
                ? "Anyone browsing Open Swaps can find it."
                : "Only people with the link can see it."
            }
            label="Also list in Open Swaps"
            onCheckedChange={(next) => form.setFieldValue("isPublic", next)}
          />
        </div>
        <div className="@[900px]:col-start-2 @[900px]:row-span-2 @[900px]:row-start-1 @[900px]:self-start">
          <PreviewPane
            example={previewTicket === null}
            priceCents={parsed.kind === "ok" ? parsed.cents : undefined}
            ticket={previewTicket ?? EXAMPLE}
            verifying={check.verifying}
          />
        </div>
        <div className="flex flex-col gap-3 @[900px]:col-start-1 @[900px]:row-start-2">
          <Button busy={create.isPending} className="w-full" disabled={!ready} type="submit">
            List my ticket
          </Button>
          {failure ? <InlineError message={failure.message} /> : null}
          {existing?.dealId ? (
            <Link
              className="text-pv-note font-bold underline underline-offset-4"
              params={{ dealId: existing.dealId }}
              to="/t/$dealId"
            >
              Open your listing
            </Link>
          ) : null}
        </div>
      </div>
    </form>
  );
}

function PreviewPane({
  ticket,
  priceCents,
  example,
  verifying,
}: {
  ticket: PassTicket;
  priceCents?: number;
  example: boolean;
  verifying: boolean;
}) {
  if (verifying) return <Skeleton className="h-[540px] w-full max-w-[458px] rounded-[28px]" />;
  return (
    <div
      aria-hidden={example || undefined}
      className="mx-auto flex w-full max-w-[458px] flex-col gap-3"
    >
      <Pass
        kind={priceCents ? "price" : "entry"}
        photo={example}
        priceCents={priceCents}
        ticket={ticket}
      />
      {example ? (
        <p className="text-pv-small text-pv-muted text-center">
          Example. Your ticket appears here after we check your receipt.
        </p>
      ) : null}
    </div>
  );
}

type Check = ReturnType<typeof useListingVerification>;

function ReceiptStep({ check }: { check: Check }) {
  if (check.verified)
    return (
      <div className="bg-pv-mint flex items-center justify-between gap-4 rounded-[18px] p-4">
        <p className="text-pv-note text-pv-fern font-bold">
          Receipt checked, {pluralize(check.verified.seats.length, "seat")} found
          <span className="text-pv-muted block font-medium">
            {check.verified.ticket.eventName}, {formatEventDate(check.verified.ticket.eventDate)}
          </span>
        </p>
        <Button onClick={() => check.reset()} type="button" variant="quiet">
          Change receipt
        </Button>
      </div>
    );
  return (
    <EmailSource
      busy={check.verifying}
      demoLabel="Try demo receipt"
      error={check.error}
      hint="The original email from Ticketmaster or AXS, as an .eml file."
      kind="listing_receipt"
      onSelect={(email) => void check.verify(email)}
      title={check.verifying ? "Checking your receipt" : "Drop your receipt here or choose a file"}
    />
  );
}

function SeatStep({ check }: { check: Check }) {
  const seats = check.verified?.seats ?? [];
  const open = seats.filter((seat) => !seat.alreadyListed);
  if (open.length === 0)
    return (
      <div className="flex flex-col items-start gap-3">
        <InlineError message="Every seat on this receipt is already listed." />
        <div className="flex gap-4">
          <Link className="text-pv-note font-bold underline underline-offset-4" to="/swaps">
            Go to My Swaps
          </Link>
          <Button onClick={() => check.reset()} type="button" variant="quiet">
            Use another receipt
          </Button>
        </div>
      </div>
    );
  if (seats.length === 1) return null;
  return <SeatPicker onChange={check.setSeatIndex} seats={seats} value={check.seatIndex} />;
}
