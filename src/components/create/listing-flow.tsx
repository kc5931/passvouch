import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useRef, useState } from "react";
import type { z } from "zod";

import { ListingFields } from "~/components/create/listing-fields";
import { priceError, SeatStep } from "~/components/create/seat-and-price";
import { ShareState } from "~/components/create/share-state";
import { EmailSource } from "~/components/email/email-source";
import type { EmailPick } from "~/components/email/email-source";
import { TaskLayout, Poster } from "~/components/layout/page";
import { Pass, TicketStub } from "~/components/ticket/pass";
import type { PassTicket } from "~/components/ticket/pass";
import { Button } from "~/components/ui/button";
import { InlineError, LiveStatus, Overline } from "~/components/ui/status";
import { failureData, toApiFailure } from "~/lib/errors";
import { pluralize } from "~/lib/format";
import { parsePriceInput } from "~/lib/money";
import { api, keys, PUBLIC_PREFIX } from "~/lib/queries";
import { defaultTransferWindowSeconds } from "~/shared/deal-status";
import type { procedureSchemas, DealViewT } from "~/shared/schemas";

type Verified = z.infer<typeof procedureSchemas.dealsVerifyListingEmail.output>;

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
  const check = useListingVerification();
  if (!check.verified)
    return (
      <TaskLayout
        artRight
        poster
        pass={<Poster label="One link per seat">Pass your seat to another fan</Poster>}
        panel={
          <div className="flex flex-col gap-5">
            <Overline className="text-pv-action">Step 1 of 2</Overline>
            <h1 className="text-[33px] leading-[1.06] font-extrabold tracking-[-0.029em] md:text-[42px]">
              Create a swap link
            </h1>
            <p className="text-pv-muted">
              Start with your original Ticketmaster or AXS purchase email.
            </p>
            <LiveStatus>{check.verifying ? "Checking your receipt" : ""}</LiveStatus>
            <EmailSource
              busy={check.verifying}
              demoLabel="Try demo receipt"
              error={check.error}
              hint="Original .eml file, up to 2 MB"
              kind="listing_receipt"
              onSelect={(email) => void check.verify(email)}
              title={check.verifying ? "Checking your receipt" : "Drop your receipt email here"}
            />
            <p className="text-pv-note text-pv-muted flex items-start gap-3">
              <Lock aria-hidden className="text-pv-fern size-5 shrink-0" />
              The buyer sees your ticket details. Your receipt stays private.
            </p>
          </div>
        }
      />
    );
  return <VerifiedListing check={check} verified={check.verified} />;
}

function useListingForm({ check, verified }: { check: Check; verified: Verified }) {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<{ deal: DealViewT; shareUrl: string } | null>(null);
  const submitted = useRef(false);

  const create = useMutation({
    mutationFn: (input: {
      verificationId: Verified["verificationId"];
      seatIndex: number;
      priceCents: number;
      isPublic: boolean;
      transferWindowSeconds: number;
    }) => api().deals.create(input),
    onSuccess: (result) => {
      queryClient.setQueryData(keys.deal(result.deal.id), result.deal);
      void queryClient.invalidateQueries({ queryKey: keys.mineAll });
      void queryClient.invalidateQueries({ queryKey: [PUBLIC_PREFIX, "deals"] });
      setCreated(result);
    },
    onError: (failure) => {
      submitted.current = false;
      if (toApiFailure(failure).code === "VERIFICATION_EXPIRED")
        check.reset("Your receipt check expired. Upload the email again.");
    },
  });

  const form = useForm({
    defaultValues: {
      price: "",
      isPublic: false,
      transferWindowSeconds: defaultTransferWindowSeconds(false),
    },
    onSubmit: ({ value }) => {
      const parsed = parsePriceInput(value.price);
      const { seatIndex } = check;
      if (parsed.kind !== "ok" || seatIndex === null || submitted.current) return;
      submitted.current = true;
      create.mutate({
        verificationId: verified.verificationId,
        seatIndex,
        priceCents: parsed.cents,
        isPublic: value.isPublic,
        transferWindowSeconds: value.transferWindowSeconds,
      });
    },
  });
  const price = useStore(form.store, (state) => state.values.price);
  const isPublic = useStore(form.store, (state) => state.values.isPublic);
  const transferWindowSeconds = useStore(form.store, (state) => state.values.transferWindowSeconds);

  return { form, price, isPublic, transferWindowSeconds, create, created };
}

function ReceiptBanner({
  count,
  busy,
  onReset,
}: {
  count: number;
  busy: boolean;
  onReset: () => void;
}) {
  return (
    <div className="text-pv-note flex flex-wrap items-center justify-between gap-2">
      <output className="text-pv-fern font-bold">
        Receipt checked, {pluralize(count, "seat")} found
      </output>
      <Button disabled={busy} onClick={onReset} type="button" variant="quiet">
        Change receipt
      </Button>
    </div>
  );
}

function VerifiedListing({ check, verified }: { check: Check; verified: Verified }) {
  const { form, price, isPublic, transferWindowSeconds, create, created } = useListingForm({
    check,
    verified,
  });
  if (created) return <ShareState deal={created.deal} shareUrl={created.shareUrl} />;

  const parsed = parsePriceInput(price);
  const seat = verified.seats.find((option) => option.index === check.seatIndex);
  const ready = parsed.kind === "ok" && seat !== undefined;
  const previewTicket: PassTicket = {
    ...verified.ticket,
    section: seat?.section ?? "-",
    row: seat?.row ?? "-",
    seat: seat?.seat ?? "-",
  };
  const failure = create.isError ? toApiFailure(create.error) : null;
  const existing = failure ? failureData(failure, "SEAT_ALREADY_LISTED") : null;

  return (
    <TaskLayout
      artRight
      compact
      pass={
        <Pass
          ticket={previewTicket}
          kind="price"
          priceCents={parsed.kind === "ok" ? parsed.cents : undefined}
        />
      }
      panel={
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <Overline className="text-pv-action">Step 2 of 2</Overline>
          <h1 className="text-[33px] leading-[1.06] font-extrabold tracking-[-0.029em] md:text-[42px]">
            Set your price
          </h1>
          <ReceiptBanner
            busy={create.isPending}
            count={verified.seats.length}
            onReset={() => check.reset()}
          />
          <SeatStep
            onChange={check.setSeatIndex}
            seatIndex={check.seatIndex}
            seats={verified.seats}
          />
          <div className="@min-[920px]/flow:hidden">
            <TicketStub ticket={previewTicket} />
          </div>
          {seat ? (
            <form.Field
              name="price"
              validators={{
                onBlur: ({ value }) => priceError(value),
                onChange: ({ value }) => priceError(value),
              }}
            >
              {(field) => (
                <ListingFields
                  busy={create.isPending}
                  isPublic={isPublic}
                  onPriceBlur={field.handleBlur}
                  onPriceChange={field.handleChange}
                  onPublicChange={(next) => form.setFieldValue("isPublic", next)}
                  onWindowChange={(seconds) => form.setFieldValue("transferWindowSeconds", seconds)}
                  price={field.state.value}
                  priceFieldError={field.state.meta.errors.map(String).find(Boolean) ?? null}
                  ready={ready}
                  transferWindowSeconds={transferWindowSeconds}
                />
              )}
            </form.Field>
          ) : null}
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
        </form>
      }
    />
  );
}

type Check = ReturnType<typeof useListingVerification>;
