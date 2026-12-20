import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import type { SubmitEvent } from "react";

import { Button } from "~/components/ui/button";
import { TextField } from "~/components/ui/field";
import { PillGroup } from "~/components/ui/pills";
import { InlineError } from "~/components/ui/status";
import { signInWithPassword, useSignOut } from "~/lib/auth";
import type { PasswordAction } from "~/lib/auth";

export function SwitchTestAccount() {
  const signOut = useSignOut();
  return (
    <>
      <Button variant="secondary" busy={signOut.isPending} onClick={() => signOut.mutate()}>
        Sign out to switch accounts
      </Button>
      {signOut.isError ? <InlineError message="We couldn’t sign you out. Try again." /> : null}
    </>
  );
}

export function PasswordForm({
  destination,
  submitting,
  setSubmitting,
  disabled,
}: {
  destination: string;
  submitting: boolean;
  setSubmitting: (busy: boolean) => void;
  disabled: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const [action, setAction] = useState<PasswordAction>("create");
  const [error, setError] = useState<string | null>(null);
  const creating = action === "create";
  const busy = disabled || submitting;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = fields.get("email");
    const password = fields.get("password");
    if (typeof email !== "string" || typeof password !== "string") {
      setError("Enter your email and password to continue.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const problem = await signInWithPassword(client, action, email.trim(), password);
      if (!problem && form.isConnected) router.history.replace(destination);
      setError(problem);
    } catch {
      setError("We couldn’t reach PassVouch. Check your connection and try again.");
    }
    setSubmitting(false);
  }

  return (
    <form
      className="flex flex-col gap-4 md:gap-5"
      method="post"
      onSubmit={(event) => void submit(event)}
    >
      <PillGroup<PasswordAction>
        label="Account access"
        className="[&_[data-checked]]:ring-pv-muted/75 [&_[data-checked]]:ring-1"
        variant="segmented"
        fill
        options={[
          { value: "create", label: "Create account", disabled: busy },
          { value: "sign-in", label: "Sign in", disabled: busy },
        ]}
        value={action}
        onValueChange={(next) => {
          setAction(next);
          setError(null);
        }}
      />
      <TextField
        label="Email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        inputClassName="border-pv-muted/75"
        required
        maxLength={254}
        readOnly={busy}
        hint={
          creating
            ? "You can make up an email like fan42@example.com."
            : "Use the email you chose when you created this account."
        }
      />
      <PasswordField key={action} busy={busy} creating={creating} />
      {error ? <InlineError message={error} /> : null}
      <Button type="submit" busy={submitting} disabled={disabled}>
        {creating ? "Create account" : "Sign in"}
        <ArrowRight aria-hidden className="size-[18px]" />
      </Button>
    </form>
  );
}

function PasswordField({ busy, creating }: { busy: boolean; creating: boolean }) {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <TextField
      label="Password"
      name="password"
      type={showPassword ? "text" : "password"}
      inputClassName="border-pv-muted/75"
      trailing={
        <button
          type="button"
          className="pv-focus pv-press text-pv-ink min-h-11 rounded-lg px-3 text-sm font-semibold"
          aria-label={showPassword ? "Hide password" : "Show password"}
          disabled={busy}
          onClick={() => setShowPassword(!showPassword)}
        >
          {showPassword ? "Hide" : "Show"}
        </button>
      }
      autoComplete={creating ? "new-password" : "current-password"}
      required
      minLength={8}
      maxLength={128}
      readOnly={busy}
      hint={creating ? "Use a unique test password with 8 to 128 characters." : undefined}
    />
  );
}
