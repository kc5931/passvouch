import { createFileRoute, useRouter } from "@tanstack/react-router";
import { ArrowUpRight, Check, Mail, Monitor, Moon, Sun, UserRound } from "lucide-react";

import { AccountPass } from "~/components/account/balance";
import { RequireSession } from "~/components/layout/page";
import { PersonaChoices } from "~/components/layout/persona-choices";
import { PillGroup } from "~/components/ui/pills";
import { useDemoAccess, useHealth, useMe, useSignOut } from "~/lib/auth";
import { THEME_OPTIONS, setThemePreference, useThemePreference } from "~/lib/theme";
import { cn } from "~/lib/utils";

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [{ title: "Account | PassVouch" }] }),
  component: AccountPage,
});

const SUBTITLE = "text-xl font-[665] leading-[1.13] tracking-[-0.016em] md:text-[23px]";
const NOTE = "text-pv-muted text-[15px] leading-[1.42] text-pretty md:text-base";
const LINK =
  "pv-focus pv-hit pv-press relative inline-flex items-center gap-1.5 text-[15px] font-semibold underline underline-offset-4 hover:text-pv-action";
const ERROR = "text-[15px] font-medium text-(--app-wine)";
const THEME_ICONS = { light: Sun, dark: Moon, system: Monitor };
const OPTIONS = THEME_OPTIONS.map(({ value, label }) => {
  const Icon = THEME_ICONS[value];
  return {
    value,
    label: (
      <>
        <Icon aria-hidden className="size-4 shrink-0 max-[338px]:hidden" />
        {label}
      </>
    ),
  };
});

function AccountPage() {
  return (
    <RequireSession reason="Sign in to see your PassVouch balance and manage your account.">
      <AccountContent />
    </RequireSession>
  );
}

function AccountContent() {
  const demo = useDemoAccess();
  const health = useHealth();
  const theme = useThemePreference();
  const { data } = useMe();
  if (!data?.user) return null;
  return (
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 hidden h-[148px] bg-(--wallet-backdrop) md:block"
      />
      <div className="mx-auto w-full max-w-[1120px] px-[18px] pt-3 pb-5 md:px-6 md:pt-9">
        <h1 className="mb-[19px] text-[31px] leading-[1.13] font-bold tracking-[-0.024em] md:mb-7 md:text-[42px] md:text-(--wallet-nav)">
          Account
        </h1>
        <div
          key={data.user.id}
          className="grid grid-cols-1 gap-[22px] md:grid-cols-[46.65%_1fr] md:gap-[6.9%]"
        >
          <div className="flex min-w-0 flex-col gap-[18px] md:gap-7">
            <AccountPass>
              <Profile />
            </AccountPass>
            {demo === "shared" ? (
              <section className="flex flex-col gap-2.5 md:gap-[15px]">
                <h2 className={SUBTITLE}>Switch demo account</h2>
                <PersonaChoices size="compact" />
              </section>
            ) : null}
          </div>
          <div
            className={cn(
              "flex min-w-0 flex-col gap-[22px] md:gap-[31px] md:pt-[66px]",
              demo && "gap-4 max-md:border-t max-md:border-pv-line max-md:pt-4",
            )}
          >
            {demo ? (
              <section className="flex flex-col gap-[7px] md:gap-3">
                <h2 className={SUBTITLE}>Demo receipts</h2>
                <p className={NOTE}>
                  {demo === "personal"
                    ? "Use sample receipts and test funds. To try both sides of a swap, sign in to a second test account in another browser."
                    : "Choose a sample receipt when you sell a ticket. Don’t upload real receipts to this shared demo."}
                </p>
              </section>
            ) : health.data ? (
              <ReceiptAccess connected={data.gmailConnected} />
            ) : null}
            <section
              className={cn(
                "border-pv-line flex flex-col gap-3 border-t pt-[22px] md:gap-[15px] md:pt-[31px]",
                demo && "max-md:pt-4",
              )}
            >
              <h2 className={SUBTITLE}>Appearance</h2>
              <PillGroup
                label="Appearance"
                variant="segmented"
                fill
                value={theme}
                onValueChange={setThemePreference}
                options={OPTIONS}
              />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function Profile() {
  const router = useRouter();
  const personal = useDemoAccess() === "personal";
  const { data } = useMe();
  const signOut = useSignOut();
  const user = data?.user;
  if (!user) return null;
  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  return (
    <div className="bg-pv-recess flex flex-col gap-2.5 p-[15px] md:px-6 md:py-[19px]">
      <div className="flex items-center gap-[11px] md:gap-[13px]">
        <span
          aria-hidden
          className="text-pv-action grid size-[42px] shrink-0 place-items-center overflow-hidden rounded-[15px] bg-(--app-glass) font-[660] md:size-[50px] md:text-lg"
        >
          {user.image ? (
            <img
              alt=""
              className="size-full object-cover"
              height={50}
              width={50}
              referrerPolicy="no-referrer"
              src={user.image}
            />
          ) : (
            initials || <UserRound className="size-5" />
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[3px] [overflow-wrap:anywhere]">
          <p className="text-lg leading-[1.13] font-[660] md:text-[21px]">{user.name}</p>
          <p className="text-pv-muted min-h-[3em] text-[13px] font-[465] tracking-[-0.02em] min-[420px]:min-h-0 md:text-base">
            {user.email.split("@").map((part, index) =>
              index ? (
                <span key={part}>
                  @<wbr />
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={signOut.isPending}
          className={cn(LINK, "shrink-0")}
          onClick={() =>
            signOut.mutate(undefined, {
              onSuccess: () => void router.navigate({ to: personal ? "/sign-in" : "/" }),
            })
          }
        >
          {signOut.isPending ? "Signing out…" : signOut.isError ? "Retry" : "Sign out"}
        </button>
      </div>
      {signOut.isError ? (
        <p role="alert" className={ERROR}>
          We couldn’t sign you out. Please try again.
        </p>
      ) : null}
    </div>
  );
}

function ReceiptAccess({ connected }: { connected: boolean }) {
  return (
    <section className="flex flex-col items-start gap-[11px] md:gap-[14px]">
      <h2 className={SUBTITLE}>Receipt access</h2>
      <div className="flex w-full items-center gap-2">
        <Mail aria-hidden className="size-[19px]" />
        <span className="font-[610]">Gmail</span>
        {connected ? (
          <span className="text-pv-fern ms-auto inline-flex items-center gap-[5px] text-sm font-[615]">
            <Check aria-hidden className="size-4" />
            Connected
          </span>
        ) : (
          <span className="text-pv-muted ms-auto text-[15px]">Not connected</span>
        )}
      </div>
      {connected ? (
        <>
          <p className={NOTE}>
            PassVouch uses read-only access to Gmail to find ticket receipts and transfer emails.
          </p>
          <a
            href="https://myaccount.google.com/linkedapps"
            target="_blank"
            rel="noreferrer"
            className={LINK}
          >
            Manage or remove access in Google <ArrowUpRight aria-hidden className="size-[15px]" />
          </a>
        </>
      ) : (
        <p className={NOTE}>Upload the original order email as an .eml file.</p>
      )}
    </section>
  );
}
