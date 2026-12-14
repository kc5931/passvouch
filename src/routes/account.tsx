import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UseMutationResult } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { LogOut, Mail, User } from "lucide-react";
import type { ReactNode } from "react";
import { sileo } from "sileo";
import type { z } from "zod";

import { Page, RequireSession } from "~/components/layout/page";
import { PersonaChoices } from "~/components/layout/persona-choices";
import { Button } from "~/components/ui/button";
import { PillGroup } from "~/components/ui/pills";
import { InlineError, PageTitle, Skeleton } from "~/components/ui/status";
import { useDemoMode, useMe, useSignOut } from "~/lib/auth";
import { failureData, toApiFailure } from "~/lib/errors";
import { formatClockTime } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { api, keys, walletQuery } from "~/lib/queries";
import { THEME_OPTIONS, setThemePreference, useThemePreference } from "~/lib/theme";
import type { ThemePreference } from "~/lib/theme";
import { currentMs, instantMs } from "~/lib/use-countdown";
import type { procedureSchemas } from "~/shared/schemas";

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [{ title: "Account | PassVouch" }] }),
  component: AccountPage,
});

function AccountPage() {
  return (
    <RequireSession reason="Sign in to see your account and balance.">
      <AccountContent />
    </RequireSession>
  );
}

function Card({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`border-pv-line bg-pv-white flex flex-col gap-4 rounded-[28px] border p-6 ${className ?? ""}`}
    >
      <h2 className="text-[22px] font-extrabold tracking-[-0.04em]">{title}</h2>
      {children}
    </section>
  );
}

function AccountContent() {
  const demo = useDemoMode();
  return (
    <Page className="flex flex-col gap-6 py-8 md:py-12" width="narrow">
      <PageTitle className="md:text-[56px]">Account</PageTitle>
      <div className="grid gap-6 md:grid-cols-2">
        <ProfileCard />
        <BalanceCard />
        <AppearanceCard />
        <ReceiptAccessCard />
        {demo ? (
          <Card className="md:col-span-2" title="Switch demo person">
            <p className="text-pv-note text-pv-muted">
              Sam lists tickets. Bea buys them. Your session changes right away.
            </p>
            <PersonaChoices size="compact" />
          </Card>
        ) : null}
      </div>
    </Page>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function ProfileCard() {
  const router = useRouter();
  const { data } = useMe();
  const signOut = useSignOut();
  const user = data?.user;
  if (!user) return null;

  function leave() {
    signOut.mutate(undefined, {
      onSuccess: () => void router.navigate({ to: "/" }),
    });
  }

  return (
    <Card title="Profile">
      <div className="flex items-center gap-4">
        <span className="rounded-pv-round bg-pv-peach text-pv-action grid size-14 shrink-0 place-items-center overflow-hidden text-[20px] font-extrabold">
          {user.image ? (
            <img
              alt=""
              className="size-full object-cover"
              height={56}
              referrerPolicy="no-referrer"
              src={user.image}
              width={56}
            />
          ) : initials(user.name) ? (
            initials(user.name)
          ) : (
            <User aria-hidden className="size-6" />
          )}
        </span>
        <div className="flex min-w-0 flex-col">
          <p className="text-pv-body font-bold [overflow-wrap:anywhere]">{user.name}</p>
          <p className="text-pv-note text-pv-muted [overflow-wrap:anywhere]">{user.email}</p>
        </div>
      </div>
      <Button
        busy={signOut.isPending}
        icon={<LogOut aria-hidden className="size-[18px]" />}
        onClick={leave}
        variant="secondary"
      >
        Sign out
      </Button>
      {signOut.isError ? (
        <InlineError message="We couldn't sign you out. Try again." onRetry={leave} />
      ) : null}
    </Card>
  );
}

function BalanceCard() {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const wallet = useQuery(walletQuery);
  const claim = useMutation({
    mutationFn: () => api().wallet.claimTestnetFunds({}),
    onSuccess: (next) => {
      queryClient.setQueryData(keys.wallet, next);
      sileo.success({ title: "Demo funds added" });
    },
  });

  let body: ReactNode;
  if (wallet.isPending) body = <Skeleton className="h-12 w-40" />;
  else if (wallet.isError || !wallet.data || me?.balanceReady === false)
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-pv-body font-bold">Setting up your balance</p>
        <Button onClick={() => void wallet.refetch()} variant="secondary">
          Retry
        </Button>
      </div>
    );
  else body = <BalanceBody claim={claim} wallet={wallet.data} />;

  return <Card title="PassVouch balance">{body}</Card>;
}

type Wallet = z.infer<typeof procedureSchemas.walletGet.output>;

function BalanceBody({
  wallet,
  claim,
}: {
  wallet: Wallet;
  claim: UseMutationResult<Wallet, Error, void>;
}) {
  const failure = claim.isError ? toApiFailure(claim.error) : null;
  const cooldown = failure ? failureData(failure, "FAUCET_COOLDOWN") : null;
  const faucet = wallet.faucet;
  const nextAt = cooldown?.nextAvailableAt ?? faucet?.nextAvailableAt ?? null;
  const full = faucet ? wallet.balanceCents >= faucet.capCents : false;
  const waiting = nextAt !== null && instantMs(nextAt) > currentMs();
  return (
    <div className="flex flex-col gap-4">
      <p className="pv-tnum text-[44px] leading-none font-extrabold tracking-[-0.055em]">
        {formatDollars(wallet.balanceCents)}
      </p>
      {wallet.testMode && faucet ? (
        <>
          <Button busy={claim.isPending} disabled={full || waiting} onClick={() => claim.mutate()}>
            Add demo funds
          </Button>
          {full ? (
            <p className="text-pv-note text-pv-muted">Your test balance is already full.</p>
          ) : null}
          {!full && waiting && nextAt ? (
            <p className="text-pv-note text-pv-muted">
              You can add more at {formatClockTime(nextAt)}.
            </p>
          ) : null}
          {failure && !cooldown ? <InlineError message={failure.message} /> : null}
          <p className="text-pv-small text-pv-muted">
            Demo funds are for trying PassVouch. They aren't real money.
          </p>
        </>
      ) : null}
    </div>
  );
}

function AppearanceCard() {
  const preference = useThemePreference();
  return (
    <Card title="Appearance">
      <PillGroup
        fill
        label="Appearance"
        onValueChange={(next: ThemePreference) => setThemePreference(next)}
        options={THEME_OPTIONS}
        value={preference}
        variant="segmented"
      />
    </Card>
  );
}

function ReceiptAccessCard() {
  const { data } = useMe();
  return (
    <Card title="Email access">
      <p className="text-pv-body flex items-center gap-2 font-bold">
        <Mail aria-hidden className="text-pv-muted size-5" />
        {data?.gmailConnected ? "Gmail receipts connected" : "Gmail receipts not connected"}
      </p>
      <p className="text-pv-note text-pv-muted">
        {data?.gmailConnected
          ? "You can pick a receipt from your inbox when you list a ticket."
          : "No problem. Upload the original receipt file when you list a ticket."}
      </p>
    </Card>
  );
}
