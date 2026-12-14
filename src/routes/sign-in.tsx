import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { TaskLayout, Poster } from "~/components/layout/page";
import { PersonaChoices } from "~/components/layout/persona-choices";
import { Button } from "~/components/ui/button";
import { InlineError, Overline } from "~/components/ui/status";
import { safeNext, startSocialSignIn, useHealth, useMe } from "~/lib/auth";

export const Route = createFileRoute("/sign-in")({
  validateSearch: (search: Record<string, unknown>): { next?: string; error?: string } => ({
    ...(typeof search.next === "string" && { next: search.next }),
    ...(typeof search.error === "string" && { error: search.error }),
  }),
  head: () => ({ meta: [{ title: "Sign in | PassVouch" }] }),
  component: SignInPage,
});

function SocialButtons({
  providers,
  next,
}: {
  providers: readonly ("google" | "apple")[];
  next: string;
}) {
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);
  const [failed, setFailed] = useState(false);

  async function start(provider: "google" | "apple") {
    setBusy(provider);
    setFailed(false);
    try {
      await startSocialSignIn(provider, next);
    } catch {
      setFailed(true);
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {providers.includes("google") ? (
        <Button
          busy={busy === "google"}
          disabled={busy === "apple"}
          className="w-full"
          icon={
            <img alt="" className="size-[21px]" height={21} src="/images/google.png" width={21} />
          }
          onClick={() => void start("google")}
          variant="secondary"
        >
          Continue with Google
        </Button>
      ) : null}
      {providers.includes("apple") ? (
        <Button
          busy={busy === "apple"}
          disabled={busy === "google"}
          className="bg-pv-ink text-pv-paper w-full"
          icon={
            <span
              aria-hidden
              className="size-5 bg-current [mask:url(/images/apple.svg)_center/contain_no-repeat]"
            />
          }
          onClick={() => void start("apple")}
        >
          Continue with Apple
        </Button>
      ) : null}
      {failed ? <InlineError message="Sign-in didn't finish. Try another method." /> : null}
    </div>
  );
}

function SignInPage() {
  const { next, error } = Route.useSearch();
  const router = useRouter();
  const health = useHealth();
  const me = useMe();
  const destination = safeNext(next);
  const demo = health.data?.demo ?? false;
  const social = health.data?.social ?? [];
  const noMethods = health.isSuccess && !demo && social.length === 0;

  function go(path: string) {
    router.history.push(path);
  }

  return (
    <TaskLayout
      artRight
      poster
      pass={<Poster label="PassVouch">See you at the show.</Poster>}
      panel={
        <div className="flex flex-col gap-6">
          <Overline className="text-pv-action">PassVouch</Overline>
          <div className="flex flex-col gap-2">
            <h1 className="text-[40px] leading-[1.05] font-extrabold tracking-[-0.055em]">
              Sign in
            </h1>
            <p className="text-pv-lead text-pv-muted">
              Buy, sell and track your tickets in one place.
            </p>
          </div>
          {error ? <InlineError message="Sign-in was canceled. Try another method." /> : null}
          {me.data?.user ? (
            <div className="flex w-full flex-col gap-3">
              <p className="text-pv-body">
                You're signed in as <strong>{me.data.user.name}</strong>.
              </p>
              <Button className="w-full" onClick={() => go(destination)}>
                Continue
              </Button>
            </div>
          ) : null}
          {!me.data?.user && social.length > 0 ? (
            <SocialButtons next={destination} providers={social} />
          ) : null}
          {demo ? (
            <div className="flex w-full flex-col gap-4">
              {social.length > 0 ? (
                <div className="text-pv-note text-pv-muted flex items-center gap-4 font-semibold">
                  <span aria-hidden className="bg-pv-line h-px flex-1" />
                  Try the live demo
                  <span aria-hidden className="bg-pv-line h-px flex-1" />
                </div>
              ) : (
                <p className="text-pv-note text-pv-muted font-semibold">Try the live demo</p>
              )}
              <PersonaChoices onSignedIn={(_persona, home) => go(next ? destination : home)} />
              <p className="text-pv-note text-pv-muted">Use sample tickets and test dollars.</p>
            </div>
          ) : null}
          {noMethods ? (
            <p className="text-pv-body text-pv-muted">
              Sign-in isn't available right now. Please check back soon.
            </p>
          ) : null}
          {health.isError ? (
            <InlineError
              message="We couldn't load the sign-in options."
              onRetry={() => void health.refetch()}
            />
          ) : null}
        </div>
      }
    />
  );
}
