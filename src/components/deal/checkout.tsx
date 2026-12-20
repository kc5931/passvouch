import { useForm } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { z } from "zod";

import { Balance, Shortfall } from "~/components/deal/checkout-balance";
import { BuyingTerms } from "~/components/deal/offer-terms";
import { CompactOffer, OfferTicket } from "~/components/deal/offer-ticket";
import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button } from "~/components/ui/button";
import { TextField } from "~/components/ui/field";
import { InlineError, Skeleton } from "~/components/ui/status";
import { useHealth, useViewerId } from "~/lib/auth";
import { failureData, toApiFailure } from "~/lib/errors";
import { formatRetryTime, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { keys, walletQuery } from "~/lib/queries";
import { STAGING_TRANSFER_EMAIL } from "~/shared/demo";
import type { DealViewT } from "~/shared/schemas";

const Email = z.string().trim().toLowerCase().max(254).email();

function emailError(value: string) {
  if (!value.trim()) return "Enter the email your ticket account uses.";
  return Email.safeParse(value).success ? undefined : "Enter a valid email.";
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function confirmationError(value: string, first: string) {
  return (
    emailError(value) ??
    (normalize(value) === normalize(first) ? undefined : "Enter the same email in both fields.")
  );
}

interface CheckoutProps {
  deal: DealViewT;
  fund: DealActions["fund"];
  onBack: () => void;
}

function useCheckoutForm(fund: CheckoutProps["fund"], canPay: boolean, sampleEmail: string) {
  const client = useQueryClient();
  const viewerId = useViewerId();
  return useForm({
    defaultValues: { ticketEmail: sampleEmail, ticketEmailConfirm: sampleEmail },
    onSubmit: ({ value }) => {
      if (
        !canPay ||
        fund.isPending ||
        emailError(value.ticketEmail) ||
        confirmationError(value.ticketEmailConfirm, value.ticketEmail)
      )
        return;
      fund.mutate(
        {
          ticketEmail: normalize(value.ticketEmail),
          ticketEmailConfirm: normalize(value.ticketEmailConfirm),
        },
        {
          onError(error) {
            const short = failureData(toApiFailure(error), "INSUFFICIENT_BALANCE");
            if (!short) return;
            client.setQueryData(walletQuery(viewerId).queryKey, (current) =>
              current ? { ...current, balanceCents: short.balanceCents } : current,
            );
            void client.invalidateQueries({ queryKey: keys.wallet });
          },
        },
      );
    },
  });
}

type CheckoutForm = ReturnType<typeof useCheckoutForm>;

function TransferEmail({ deal, form }: { deal: DealViewT; form: CheckoutForm }) {
  const demo = deal.ticket.provider === "demo";
  const provider = ticketProvider(deal.ticket.provider);
  const seller = deal.sellerFirstName || "The seller";
  const hint = demo
    ? "Enter an email for this demo transfer."
    : `Use your ${provider} sign-in email`;
  return (
    <div className="grid gap-[11px] md:gap-[15px]">
      <div className="grid gap-1.5">
        <p className="text-pv-muted text-sm leading-[1.4] [overflow-wrap:anywhere] md:text-base">
          {hint}
          {!demo ? (
            <>
              <span className="md:hidden"> for the transfer.</span>
              <span className="hidden md:inline">
                . {seller} will send the ticket to this email.
              </span>
            </>
          ) : null}
        </p>
        <form.Field
          name="ticketEmail"
          validators={{
            onChange: ({ value }) => emailError(value),
          }}
        >
          {(field) => (
            <TextField
              label={demo ? "Email" : `${provider} email`}
              name={field.name}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="gap-1.5 [&:has([aria-invalid=true])_label]:text-(--app-wine)"
              inputClassName="h-[46px] px-3.5 md:h-[51px]"
              error={
                field.state.meta.isBlurred
                  ? (field.state.meta.errors.map(String).find(Boolean) ??
                    emailError(field.state.value))
                  : null
              }
              maxLength={254}
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.value)}
              value={field.state.value}
            />
          )}
        </form.Field>
      </div>
      <form.Field
        name="ticketEmailConfirm"
        validators={{
          onChangeListenTo: ["ticketEmail"],
          onChange: ({ value, fieldApi }) =>
            confirmationError(value, fieldApi.form.getFieldValue("ticketEmail")),
        }}
      >
        {(field) => (
          <TextField
            label="Confirm email"
            name={field.name}
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            className="gap-1.5 [&:has([aria-invalid=true])_label]:text-(--app-wine)"
            inputClassName="h-[46px] px-3.5 md:h-[51px]"
            error={
              field.state.meta.isBlurred
                ? (field.state.meta.errors.map(String).find(Boolean) ??
                  emailError(field.state.value))
                : null
            }
            maxLength={254}
            onBlur={field.handleBlur}
            onChange={(event) => field.handleChange(event.target.value)}
            value={field.state.value}
          />
        )}
      </form.Field>
    </div>
  );
}

function Payment({
  deal,
  fund,
  sampleEmail,
}: {
  deal: DealViewT;
  fund: CheckoutProps["fund"];
  sampleEmail: string;
}) {
  const viewerId = useViewerId();
  const balance = useQuery({ ...walletQuery(viewerId), refetchOnMount: "always" });
  const data = balance.data;
  const price = deal.money.priceCents;
  const canPay = !!data && data.balanceCents >= price;
  const form = useCheckoutForm(fund, canPay, sampleEmail);
  const failure = fund.isError ? toApiFailure(fund.error) : null;
  const retry = failure ? failureData(failure, "DEAL_RESERVED") : null;
  const total = formatDollars(price);
  return (
    <form
      className="grid gap-3 md:gap-[21px]"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {sampleEmail ? (
        <div className="grid gap-1.5">
          <h2 className="font-bold">Sample transfer email</h2>
          <p className="wrap-anywhere">{sampleEmail}</p>
          <p className="text-pv-muted text-sm md:text-base">
            This swap uses test funds. No email will be sent.
          </p>
        </div>
      ) : (
        <TransferEmail form={form} deal={deal} />
      )}
      {failure && failure.code !== "INSUFFICIENT_BALANCE" ? (
        <InlineError
          message={
            retry
              ? `${failure.message} Try again around ${formatRetryTime(retry.retryAt)}.`
              : failure.message
          }
        />
      ) : null}
      {balance.isError && !data ? (
        <InlineError
          message="We couldn’t check your balance."
          onRetry={() => void balance.refetch()}
        />
      ) : (
        <Balance balance={data?.balanceCents} total={total} />
      )}
      {data && !canPay ? (
        <Shortfall data={data} deal={deal} />
      ) : (
        <form.Subscribe
          selector={({ canSubmit, values }) =>
            canSubmit &&
            !emailError(values.ticketEmail) &&
            !confirmationError(values.ticketEmailConfirm, values.ticketEmail)
          }
        >
          {(valid) => (
            <Button type="submit" busy={fund.isPending} disabled={!canPay || !valid}>
              Pay {total}
              <LockKeyhole aria-hidden className="size-4" />
            </Button>
          )}
        </form.Subscribe>
      )}
    </form>
  );
}

export function Checkout({ deal, fund, onBack }: CheckoutProps) {
  const health = useHealth();
  const sampleEmail = health.data?.emailPassword ? STAGING_TRANSFER_EMAIL : "";
  return (
    <div className="motion-safe:ease-pv-out relative isolate motion-safe:transition-[opacity,translate] motion-safe:duration-150 motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[70px] bg-(--wallet-backdrop) md:block"
      />
      <div className="mx-auto grid max-w-[1108px] gap-3.5 px-[18px] pt-[6px] pb-7 md:grid-cols-[48%_1fr] md:gap-[8%] md:pt-[64px]">
        <div className="hidden min-w-0 md:block">
          <OfferTicket deal={deal} />
          <div className="border-pv-line mt-6 border-t pt-6">
            <BuyingTerms deal={deal} checkout />
          </div>
        </div>
        <div className="grid min-w-0 content-start gap-3.5 md:gap-6 md:pt-[32px]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h1 className="text-[31px] leading-[1.2] font-bold tracking-[-0.04em] md:text-[40px]">
              Checkout
            </h1>
            <Button
              type="button"
              className="text-pv-action gap-1.5 px-0 text-[15px] md:text-base"
              variant="link"
              disabled={fund.isPending}
              onClick={onBack}
            >
              <ArrowLeft aria-hidden className="size-[17px]" />
              Back to ticket
            </Button>
          </div>
          <CompactOffer deal={deal} />
          {health.data ? (
            <Payment key={sampleEmail} deal={deal} fund={fund} sampleEmail={sampleEmail} />
          ) : health.isError ? (
            <InlineError
              message="We couldn’t load checkout."
              onRetry={() => void health.refetch()}
            />
          ) : (
            <Skeleton className="h-48" />
          )}
          <div className="md:hidden">
            <BuyingTerms deal={deal} checkout />
          </div>
        </div>
      </div>
    </div>
  );
}
