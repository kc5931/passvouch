import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { z } from "zod";

import { ListingFields } from "~/components/create/listing-fields";
import { ListingStep, ReceiptStep, STEP_GRID } from "~/components/create/listing-step";
import { priceError, SeatTicket } from "~/components/create/seat-and-price";
import { ShareState } from "~/components/create/share-state";
import type { EmailPick } from "~/components/email/email-source";
import { InlineError } from "~/components/ui/status";
import type { ApiFailure } from "~/lib/errors";
import { failureData, toApiFailure } from "~/lib/errors";
import { parsePriceInput } from "~/lib/money";
import { api, keys, PUBLIC_PREFIX } from "~/lib/queries";
import { cn } from "~/lib/utils";
import { defaultTransferWindowSeconds } from "~/shared/deal-status";
import type { procedureSchemas, DealViewT } from "~/shared/schemas";

type Verified = z.infer<typeof procedureSchemas.dealsVerifyListingEmail.output>;

function useListingVerification() {
  const [verified, setVerified] = useState<Verified | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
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
      if (mine === attempt.current) setError(toApiFailure(failure));
    } finally {
      if (mine === attempt.current) setVerifying(false);
    }
  }

  /** Clears the check and makes any response still in flight stale. */
  function reset(message?: ApiFailure) {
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
  if (!check.verified || check.verified.seats.every((seat) => seat.alreadyListed))
    return (
      <ReceiptStep
        busy={check.verifying}
        failure={check.error}
        onSelect={(email) => void check.verify(email)}
        reset={() => check.reset()}
        listed={check.verified?.ticket}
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
      const reason = toApiFailure(failure);
      if (reason.code === "VERIFICATION_EXPIRED") check.reset(reason);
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

type Check = ReturnType<typeof useListingVerification>;
function VerifiedListing({ check, verified }: { check: Check; verified: Verified }) {
  const { form, price, isPublic, transferWindowSeconds, create, created } = useListingForm({
    check,
    verified,
  });
  if (created) return <ShareState deal={created.deal} shareUrl={created.shareUrl} />;
  const demo = verified.ticket.provider === "demo";
  const seat = verified.seats.find((option) => option.index === check.seatIndex);
  const ready = parsePriceInput(price).kind === "ok" && !!seat && !seat.alreadyListed;
  const failure = create.isError ? toApiFailure(create.error) : null;
  const existing = failure ? failureData(failure, "SEAT_ALREADY_LISTED") : null;
  return (
    <ListingStep title={demo ? "Demo listing" : "Set your price"} step={2}>
      <form
        className={cn(STEP_GRID, "gap-y-3.5")}
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <SeatTicket
          ticket={verified.ticket}
          seats={verified.seats}
          value={check.seatIndex}
          busy={create.isPending}
          onChange={(next) => {
            if (create.isPending) return;
            create.reset();
            check.setSeatIndex(next);
          }}
          onReset={() => check.reset()}
        />
        <div className="flex min-w-0 flex-col gap-[18px] md:gap-[25px]">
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
                demo={demo}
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
          {failure ? <InlineError message={failure.message} /> : null}
          {existing?.dealId ? (
            <Link
              to="/t/$dealId"
              params={{ dealId: existing.dealId }}
              className="pv-focus pv-hit self-start font-semibold underline underline-offset-4"
            >
              Open your listing
            </Link>
          ) : null}
        </div>
      </form>
    </ListingStep>
  );
}
