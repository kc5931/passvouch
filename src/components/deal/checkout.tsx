import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Lock, Mail, Plus } from "lucide-react";
import { sileo } from "sileo";
import { z } from "zod";

import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button, buttonStyles } from "~/components/ui/button";
import { TextField } from "~/components/ui/field";
import { InlineError } from "~/components/ui/status";
import { failureData, toApiFailure } from "~/lib/errors";
import { formatRetryTime, formatSeatLine, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { api, keys, walletQuery } from "~/lib/queries";
import type { DealViewT } from "~/shared/schemas";

const Email = z.string().trim().toLowerCase().max(254).email();

function emailError(value: string): string | undefined {
  if (value.trim() === "") return "Enter the email your ticket account uses.";
  return Email.safeParse(value).success ? undefined : "Enter a valid email.";
}

interface CheckoutProps {
  deal: DealViewT;
  fund: DealActions["fund"];
  onBack: () => void;
}

/**
 * Two matching ticket-account emails, then one pay action. Success is shown only after the server
 * answers.
 */
function useCheckoutForm(fund: CheckoutProps["fund"]) {
  return useForm({
    defaultValues: { ticketEmail: "", ticketEmailConfirm: "" },
    onSubmit: ({ value }) => {
      if (fund.isPending) return;
      fund.mutate({
        ticketEmail: value.ticketEmail.trim().toLowerCase(),
        ticketEmailConfirm: value.ticketEmailConfirm.trim().toLowerCase(),
      });
    },
  });
}

export function Checkout({ deal, fund, onBack }: CheckoutProps) {
  const form = useCheckoutForm(fund);
  const total = formatDollars(deal.money.priceCents);
  return (
    <div className="flex flex-col gap-5">
      <p className="font-pv-mono text-pv-action text-xs font-semibold tracking-[0.12em] uppercase">
        Checkout
      </p>
      <h1 className="text-[33px] leading-[1.06] font-extrabold tracking-[-0.035em] md:text-[42px]">
        Where should {deal.sellerFirstName || "the seller"} send it?
      </h1>
      <p className="text-pv-muted">{formatSeatLine(deal.ticket)}</p>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field name="ticketEmail" validators={{ onBlur: ({ value }) => emailError(value) }}>
          {(field) => (
            <TextField
              autoComplete="email"
              error={field.state.meta.errors.map(String).find(Boolean) ?? null}
              hint={
                deal.ticket.provider === "demo"
                  ? "Use an email for this demo ticket."
                  : `Use the email you sign in to ${ticketProvider(deal.ticket.provider)} with.`
              }
              leading={<Mail aria-hidden className="size-5" />}
              inputMode="email"
              label="Ticket account email"
              maxLength={254}
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.value)}
              type="email"
              value={field.state.value}
            />
          )}
        </form.Field>
        <form.Field
          name="ticketEmailConfirm"
          validators={{
            onChangeListenTo: ["ticketEmail"],
            onChange: ({ value, fieldApi }) =>
              value &&
              fieldApi.state.meta.isBlurred &&
              value.trim().toLowerCase() !==
                fieldApi.form.getFieldValue("ticketEmail").trim().toLowerCase()
                ? "The two emails don't match."
                : undefined,
            onBlur: ({ value, fieldApi }) =>
              emailError(value) ??
              (value.trim().toLowerCase() ===
              fieldApi.form.getFieldValue("ticketEmail").trim().toLowerCase()
                ? undefined
                : "The two emails don't match."),
          }}
        >
          {(field) => (
            <TextField
              autoComplete="off"
              error={field.state.meta.errors.map(String).find(Boolean) ?? null}
              leading={<Mail aria-hidden className="size-5" />}
              inputMode="email"
              label="Confirm email"
              maxLength={254}
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.value)}
              type="email"
              value={field.state.value}
            />
          )}
        </form.Field>
        <Payment form={form} fund={fund} total={total} />
      </form>
      <Button disabled={fund.isPending} variant="quiet" onClick={onBack}>
        Back to ticket
      </Button>
    </div>
  );
}

/** Not enough balance. Demo access can top up right here, otherwise Account explains the options. */
function ShortOnFunds({ message, dealTotal }: { message: string; dealTotal: string }) {
  const queryClient = useQueryClient();
  const wallet = useQuery(walletQuery);
  const topUp = useMutation({
    mutationFn: () => api().wallet.claimTestnetFunds({}),
    onSuccess: (next) => {
      queryClient.setQueryData(keys.wallet, next);
      sileo.success({ title: "Demo funds added", description: `Now pay ${dealTotal}.` });
    },
  });
  const canTopUp = wallet.data?.testMode === true && wallet.data.faucet !== null;
  if (topUp.isSuccess)
    return (
      <p className="text-pv-note text-pv-fern font-semibold">
        Demo funds added. You can now retry payment.
      </p>
    );
  return (
    <div className="bg-pv-peach flex flex-col gap-3 rounded-[18px] p-4" role="alert">
      <p className="text-pv-note font-semibold">{message}</p>
      {canTopUp ? (
        <Button
          type="button"
          icon={<Plus aria-hidden className="size-5" />}
          busy={topUp.isPending}
          onClick={() => topUp.mutate()}
          variant="secondary"
        >
          Add demo funds
        </Button>
      ) : (
        <Link className={buttonStyles("secondary")} to="/account">
          Open Account
        </Link>
      )}
      {topUp.isError ? (
        <p className="text-pv-note font-semibold">{toApiFailure(topUp.error).message}</p>
      ) : null}
    </div>
  );
}

function Payment({
  form,
  fund,
  total,
}: {
  form: ReturnType<typeof useCheckoutForm>;
  fund: CheckoutProps["fund"];
  total: string;
}) {
  const failure = fund.isError ? toApiFailure(fund.error) : null;
  const retry = failure ? failureData(failure, "DEAL_RESERVED") : null;
  const short = failure ? failureData(failure, "INSUFFICIENT_BALANCE") : null;

  return (
    <>
      {" "}
      {failure && !short ? (
        <InlineError
          message={
            retry
              ? `${failure.message} Try again around ${formatRetryTime(retry.retryAt)}.`
              : failure.message
          }
        />
      ) : null}
      {short ? <ShortOnFunds dealTotal={total} message={failure?.message ?? ""} /> : null}
      <dl className="text-pv-note flex flex-col gap-2">
        <div className="flex justify-between">
          <dt>Buyer fee</dt>
          <dd>$0</dd>
        </div>
        <div className="border-pv-line flex justify-between border-t pt-2 text-xl font-bold">
          <dt>Total</dt>
          <dd>{total}</dd>
        </div>
      </dl>
      <form.Subscribe
        selector={({ canSubmit, values }) =>
          canSubmit &&
          !emailError(values.ticketEmail) &&
          values.ticketEmail.trim().toLowerCase() === values.ticketEmailConfirm.trim().toLowerCase()
        }
      >
        {(canSubmit) => (
          <Button
            busy={fund.isPending}
            disabled={!canSubmit}
            icon={<Lock aria-hidden className="size-[19px]" />}
            type="submit"
          >
            Pay {total}
          </Button>
        )}
      </form.Subscribe>
      <p className="text-pv-small text-pv-muted text-center">
        Your payment is held until you confirm the ticket.
      </p>
    </>
  );
}
