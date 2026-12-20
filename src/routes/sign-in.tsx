import { useIsMutating, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter, useRouterState } from "@tanstack/react-router";
import { ArrowRight, LockKeyhole, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";

import { PasswordForm, SwitchTestAccount } from "~/components/layout/password-form";
import { PersonaChoices, SignInArt } from "~/components/layout/persona-choices";
import { TicketPrint, ticketPalette } from "~/components/ticket/print";
import { Button, buttonStyles } from "~/components/ui/button";
import { InlineError, Skeleton } from "~/components/ui/status";
import { safeNext, startSocialSignIn, useHealth, useMe } from "~/lib/auth";
import { formatEventDate, ticketProvider } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { dealQuery, keys } from "~/lib/queries";
import { cn } from "~/lib/utils";
import { NanoId } from "~/shared/schemas";
import type { DealViewT } from "~/shared/schemas";

export const Route = createFileRoute("/sign-in")({
  validateSearch: (search: Record<string, unknown>): { next?: string; error?: string } => ({
    ...(typeof search.next === "string" && { next: search.next }),
    ...(typeof search.error === "string" && { error: search.error }),
  }),
  head: () => ({ meta: [{ title: "Sign in | PassVouch" }] }),
  component: SignInPage,
});

function CheckoutTicket({ deal }: { deal: DealViewT }) {
  const { ticket, money } = deal;
  const palette = ticketPalette(ticket.eventName);
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-[21px] shadow-[0_5px_15px_rgb(0_0_0/0.045)] md:rounded-[24px]",
        palette.background,
        palette.foreground,
      )}
    >
      <div className="relative isolate flex min-h-[142px] flex-col justify-between gap-[15px] overflow-hidden p-[17px] pe-[34%] [overflow-wrap:anywhere] md:min-h-[202px] md:p-6 md:pe-[36%]">
        <TicketPrint
          title={ticket.eventName}
          className="absolute -end-[3%] top-1/2 -z-10 aspect-square w-[39%] -translate-y-1/2"
        />
        <span className="flex items-center gap-1 text-sm font-semibold md:text-base">
          <ShieldCheck aria-hidden className="size-4 shrink-0" />
          {ticket.provider === "demo"
            ? "Sample ticket"
            : `${ticketProvider(ticket.provider)} receipt verified`}
        </span>
        <div className="text-[15px] font-[535] md:text-lg">
          <p className="mb-1.5 text-[22px] leading-[1.13] font-[680] tracking-tight md:text-[32px]">
            {ticket.eventName}
          </p>
          <time dateTime={ticket.eventDate}>{formatEventDate(ticket.eventDate)}</time>
          {ticket.venue ? <p>{ticket.venue}</p> : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 bg-(--app-cream) px-[17px] py-2.5 text-[15px] font-[630] text-(--app-carbon) md:px-6 md:text-[18px]">
        <span className="[overflow-wrap:anywhere]">
          Sec {ticket.section}, Row {ticket.row}, Seat {ticket.seat}
        </span>
        <strong className="text-[21px] md:text-[26px]">{formatDollars(money.priceCents)}</strong>
      </div>
    </div>
  );
}

function SignInPage() {
  const { next } = Route.useSearch();
  const router = useRouter();
  const health = useHealth();
  const me = useMe();
  const destination = safeNext(next);
  const dealId = NanoId.safeParse(/^\/t\/([^/?#]+)(?:[?#]|$)/.exec(destination)?.[1]).data;
  const checkout = Boolean(dealId && /[?&]checkout=1(?:[&#]|$)/.test(destination));
  const deal = useQuery({ ...dealQuery(dealId ?? ""), enabled: checkout });
  const ticket = checkout && deal.data?.status === "open" ? deal.data : null;
  const emailPassword = health.data?.emailPassword ?? false;
  const demo = !emailPassword && Boolean(health.data?.demo);
  const social = health.data?.social ?? [];
  const [submitting, setSubmitting] = useState(false);
  const changingPersona = useIsMutating({ mutationKey: keys.persona });
  const leaving = useRouterState({ select: (state) => state.location.pathname !== "/sign-in" });
  const user = changingPersona || submitting || leaving ? null : me.data?.user;
  const failed = health.isError && !health.data;
  const noMethods = health.isSuccess && !emailPassword && !demo && social.length === 0;
  const demoOnly = demo && !social.length;
  const title = user
    ? "You’re signed in"
    : noMethods
      ? "Sign-in unavailable"
      : checkout
        ? "Sign in to check out"
        : demoOnly || emailPassword
          ? "Try PassVouch"
          : "Sign in to PassVouch";
  function introduction() {
    if (user) return `Continue as ${emailPassword ? user.email : user.name}.`;
    if (failed) return "We couldn’t load the sign-in options. Try again.";
    if (noMethods)
      return "No sign-in methods are available right now. You can still browse tickets and try again later.";
    if (emailPassword)
      return checkout
        ? "You’ll return to this ticket after signing in. Checkout uses test funds."
        : "Practice a swap with sample tickets and test funds. You don’t need real tickets or personal details.";
    if (checkout)
      return "You’ll return to this ticket after signing in. Signing in won’t reserve a seat or charge you.";
    if (demoOnly)
      return "Choose a shared account to practice a swap with sample tickets and test money.";
    return "Use the same method each time to find your swaps and balance.";
  }
  return (
    <div
      className={cn(
        "mx-auto grid w-full max-w-[1080px] items-center gap-6 px-[18px] pb-safe-or-9 md:grid-cols-[48%_1fr] md:gap-[8%] md:px-6",
        emailPassword
          ? "pt-4 md:pt-14"
          : checkout
            ? "pt-[34px] md:pt-[156px]"
            : demoOnly
              ? "pt-[55px] md:pt-[156px]"
              : "pt-[25px] md:pt-[105px]",
      )}
    >
      {ticket ? <CheckoutTicket deal={ticket} /> : <SignInArt />}
      <div className="flex min-w-0 flex-col gap-[26px] md:gap-[30px]">
        <div className="flex flex-col gap-3 text-center [overflow-wrap:anywhere] md:gap-[15px] md:text-start">
          <h1 className="text-[clamp(26px,8vw,31px)] leading-[1.12] font-[700] tracking-[-0.031em] md:text-[39px]">
            {title}
          </h1>
          <p className="text-pv-muted mx-auto max-w-[33ch] text-[16px] leading-[1.43] text-balance md:mx-0 md:max-w-none md:text-[18px] md:text-pretty">
            {introduction()}
          </p>
        </div>
        {user ? (
          <div className="grid gap-3">
            <Button onClick={() => router.history.push(next ? destination : "/swaps")}>
              {next ? "Continue" : "Continue to My swaps"}
              <ArrowRight aria-hidden className="size-[18px]" />
            </Button>
            {emailPassword ? <SwitchTestAccount /> : null}
          </div>
        ) : failed ? (
          <Button busy={health.isFetching} onClick={() => void health.refetch()}>
            Try again
          </Button>
        ) : noMethods ? (
          <Link to="/browse" className={buttonStyles("primary")}>
            Browse tickets
            <ArrowRight aria-hidden className="size-[18px]" />
          </Link>
        ) : health.isPending || me.isPending ? (
          <Skeleton className="h-[110px] w-full" />
        ) : (
          <SignInMethods
            destination={destination}
            demo={demo}
            social={social}
            ticket={ticket}
            password={emailPassword ? { submitting, setSubmitting } : null}
          />
        )}
      </div>
    </div>
  );
}

function SignInMethods({
  destination,
  demo,
  social,
  ticket,
  password,
}: {
  destination: string;
  demo: boolean;
  social: readonly ("apple" | "google")[];
  ticket: DealViewT | null;
  password: { submitting: boolean; setSubmitting: (busy: boolean) => void } | null;
}) {
  const { error } = Route.useSearch();
  const demoOnly = demo && !social.length;
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);
  const [cancelled, setCancelled] = useState(Boolean(error));
  async function start(provider: "google" | "apple") {
    setBusy(provider);
    setCancelled(false);
    try {
      await startSocialSignIn(provider, destination);
    } catch {
      setCancelled(true);
      setBusy(null);
    }
  }
  return (
    <>
      {cancelled ? <InlineError message="Sign-in didn’t finish. Try again." /> : null}
      {social.length ? (
        <div className="flex flex-col gap-3">
          {social.includes("google") ? (
            <Button
              variant="secondary"
              busy={busy === "google"}
              disabled={password?.submitting || busy === "apple"}
              onClick={() => void start("google")}
              icon={
                <img
                  alt=""
                  className="size-[21px]"
                  height={21}
                  src="/images/google.png"
                  width={21}
                />
              }
            >
              Continue with Google
            </Button>
          ) : null}
          {social.includes("apple") ? (
            <Button
              busy={busy === "apple"}
              disabled={password?.submitting || busy === "google"}
              onClick={() => void start("apple")}
              className="bg-pv-ink text-pv-paper md:bg-pv-ink md:text-pv-paper"
              icon={
                <span
                  aria-hidden
                  className="size-5 bg-current [mask:url(/images/apple.svg)_center/contain_no-repeat]"
                />
              }
            >
              Continue with Apple
            </Button>
          ) : null}
          {ticket && ticket.ticket.provider !== "demo" ? (
            <p className="text-pv-muted flex items-start gap-2 pt-2 text-sm md:text-base">
              <Mail aria-hidden className="mt-0.5 size-[17px] shrink-0" />
              Enter your {ticketProvider(ticket.ticket.provider)} email separately at checkout.
            </p>
          ) : social.includes("google") ? (
            <p className="text-pv-muted flex items-center justify-center gap-2 text-sm md:text-base">
              <LockKeyhole aria-hidden className="size-4 shrink-0" />
              Signing in doesn’t request inbox access.
            </p>
          ) : null}
        </div>
      ) : null}
      {password ? (
        <PasswordForm destination={destination} disabled={busy !== null} {...password} />
      ) : null}
      {demo ? (
        <DemoChoices demoOnly={demoOnly} destination={destination} disabled={busy !== null} />
      ) : null}
    </>
  );
}

function DemoChoices({
  demoOnly,
  destination,
  disabled,
}: {
  demoOnly: boolean;
  destination: string;
  disabled: boolean;
}) {
  const { next } = Route.useSearch();
  const router = useRouter();
  return (
    <div className={cn("flex flex-col gap-3", !demoOnly && "border-pv-line border-t pt-6 md:pt-7")}>
      {!demoOnly ? (
        <>
          <h2 className="text-[21px] leading-tight font-[690] tracking-tight md:text-[23px]">
            Try the demo
          </h2>
          <p className="text-pv-muted text-[15px] text-pretty md:text-base">
            Use sample tickets and test money in a shared account.
          </p>
        </>
      ) : null}
      <PersonaChoices
        disabled={disabled}
        size={demoOnly ? "large" : "inline"}
        onSignedIn={(_persona, home) => router.history.push(next ? destination : home)}
      />
      {demoOnly ? (
        <p className="text-pv-muted mt-2 flex items-start gap-2 text-sm md:text-base">
          <UserRound aria-hidden className="mt-0.5 size-[17px] shrink-0" />
          Switch roles in Account. Avoid sharing personal information in the demo.
        </p>
      ) : null}
    </div>
  );
}
