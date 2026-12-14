import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UseMutationResult } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { LogOut, Mail, User, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { sileo } from "sileo";
import type { z } from "zod";

import { Board } from "~/components/layout/board";
import { RequireSession } from "~/components/layout/page";
import { PersonaChoices } from "~/components/layout/persona-choices";
import { Guilloche } from "~/components/ticket/art";
import { Button } from "~/components/ui/button";
import { PillGroup } from "~/components/ui/pills";
import { InlineError, Skeleton } from "~/components/ui/status";
import { useDemoMode, useMe, useSignOut } from "~/lib/auth";
import { failureData, toApiFailure } from "~/lib/errors";
import { formatClockTime } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { api, keys, walletQuery } from "~/lib/queries";
import { THEME_OPTIONS, setThemePreference, useThemePreference } from "~/lib/theme";
import type { ThemePreference } from "~/lib/theme";
import { useNow, instantMs } from "~/lib/use-countdown";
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
      className={`border-pv-line bg-pv-white rounded-pv-pass flex flex-col gap-4 border p-6 ${className ?? ""}`}
    >
      <h2 className="text-[22px] font-extrabold tracking-[-0.04em]">{title}</h2>
      {children}
    </section>
  );
}

function AccountContent() {
  const demo = useDemoMode();
  return (
    <Board
      title="Account"
      description="Manage your balance, receipt access and appearance."
      rail={
        <>
          <ProfileCard />
          <AppearanceCard />
        </>
      }
    >
      <BalanceCard />
      <ReceiptAccessCard />
      {demo ? (
        <Card title="Switch demo person">
          <p className="text-pv-note text-pv-muted">
            Switch between Sam, who sells tickets, and Bea, who buys them.
          </p>
          <PersonaChoices size="compact" />
        </Card>
      ) : null}
    </Board>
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
      <div className="flex items-center gap-3">
        <span className="rounded-pv-round bg-pv-peach text-pv-action grid size-11 shrink-0 place-items-center overflow-hidden text-[15px] font-extrabold">
          {user.image ? (
            <img
              alt=""
              className="size-full object-cover"
              height={44}
              referrerPolicy="no-referrer"
              src={user.image}
              width={44}
            />
          ) : initials(user.name) ? (
            initials(user.name)
          ) : (
            <User aria-hidden className="size-5" />
          )}
        </span>
        <div className="flex min-w-0 flex-col">
          <p className="text-pv-body font-bold [overflow-wrap:anywhere]">{user.name}</p>
          <p className="text-pv-small text-pv-muted [overflow-wrap:anywhere]">{user.email}</p>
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

  return (
    <Card
      title="PassVouch balance"
      className={
        wallet.data && !wallet.isError && me?.balanceReady !== false
          ? "text-pv-cream [&_.text-pv-muted]:text-pv-cream relative isolate overflow-hidden"
          : "relative isolate overflow-hidden"
      }
    >
      {body}
    </Card>
  );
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
  const now = useNow(1000);
  const waiting = nextAt !== null && instantMs(nextAt) > now;
  return (
    <div className="flex flex-col items-start gap-4">
      <div aria-hidden className="@container absolute inset-0 -z-10 bg-(--bo-fir)">
        <Guilloche
          ink="fir"
          className="[mask-image:radial-gradient(ellipse_58%_100%_at_96%_45%,black,transparent)] opacity-25"
        />
      </div>
      <p className="pv-tnum text-[clamp(38px,6vw,64px)] leading-none font-extrabold tracking-[-0.055em]">
        {formatDollars(wallet.balanceCents)}
      </p>
      {wallet.testMode && faucet ? (
        <>
          <Button
            icon={<Plus aria-hidden className="size-5" />}
            className="bg-pv-cream text-pv-print-ink"
            busy={claim.isPending}
            disabled={full || waiting}
            onClick={() => claim.mutate()}
          >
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
        className="self-start"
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
    <Card title="Receipt access">
      <p className="text-pv-body flex items-center gap-2 font-bold">
        <Mail aria-hidden className="text-pv-muted size-5" />
        Gmail{" "}
        <span
          className={
            data?.gmailConnected
              ? "text-pv-small text-pv-fern bg-pv-mint ms-auto rounded-full px-3 py-1"
              : "text-pv-muted text-pv-small ms-auto"
          }
        >
          {data?.gmailConnected ? "Connected" : "Not connected"}
        </span>
      </p>
      <p className="text-pv-note text-pv-muted">
        {data?.gmailConnected
          ? "You can pick a receipt from your inbox when you list a ticket."
          : "Upload the original receipt file when you list a ticket."}
      </p>
    </Card>
  );
}
