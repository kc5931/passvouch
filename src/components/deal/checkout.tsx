import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { sileo } from "sileo";
import { z } from "zod";

import type { DealActions } from "~/components/deal/use-deal-actions";
import { Button, buttonStyles } from "~/components/ui/button";
import { Modal } from "~/components/ui/dialog";
import { TextField } from "~/components/ui/field";
import { InlineError } from "~/components/ui/status";
import { failureData, toApiFailure } from "~/lib/errors";
import { formatRetryTime } from "~/lib/format";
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
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Two matching ticket-account emails, then one pay action. Success is shown only after the server
 * answers.
 */
export function CheckoutDialog({ deal, fund, open, onOpenChange }: CheckoutProps) {
  const form = useForm({
    defaultValues: { ticketEmail: "", ticketEmailConfirm: "" },
    onSubmit: ({ value }) => {
      if (fund.isPending) return;
      fund.mutate({
        ticketEmail: value.ticketEmail.trim().toLowerCase(),
        ticketEmailConfirm: value.ticketEmailConfirm.trim().toLowerCase(),
      });
    },
  });
  const total = formatDollars(deal.money.priceCents);
  const failure = fund.isError ? toApiFailure(fund.error) : null;
  const retry = failure ? failureData(failure, "DEAL_RESERVED") : null;
  const short = failure ? failureData(failure, "INSUFFICIENT_BALANCE") : null;

  return (
    <Modal
      description={`Section ${deal.ticket.section}, Row ${deal.ticket.row}, Seat ${deal.ticket.seat}. Buyer fee $0. Total ${total}.`}
      onOpenChange={onOpenChange}
      open={open}
      title="Where should the ticket go?"
    >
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
              hint="The email you use for Ticketmaster or AXS."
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
        <form.Subscribe selector={(state) => state.canSubmit}>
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
      </form>
    </Modal>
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
  return (
    <div className="bg-pv-peach flex flex-col gap-3 rounded-[18px] p-4" role="alert">
      <p className="text-pv-note font-semibold">{message}</p>
      {canTopUp ? (
        <Button busy={topUp.isPending} onClick={() => topUp.mutate()} variant="secondary">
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
