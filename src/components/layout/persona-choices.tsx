import { Mail, Ticket } from "lucide-react";
import { sileo } from "sileo";

import { Button } from "~/components/ui/button";
import { PERSONAS, personaOf, useMe, useSwitchPersona } from "~/lib/auth";
import type { Persona } from "~/lib/auth";

interface PersonaChoicesProps {
  /** Called after the session switched. Receives the person's default landing path. */
  onSignedIn?: (persona: Persona, home: string) => void;
  /** `large` is the sign-in pair. `compact` is the account quick switch. */
  size?: "large" | "compact";
}

/** One-tap sample people. Hidden by callers unless demo access is enabled on the server. */
export function PersonaChoices({ onSignedIn, size = "large" }: PersonaChoicesProps) {
  const switchPersona = useSwitchPersona();
  const { data } = useMe();
  const current = personaOf(data?.user?.name);

  function choose(persona: Persona) {
    switchPersona.mutate(persona, {
      onSuccess: () => {
        sileo.success({ title: `Signed in as ${PERSONAS[persona].name}` });
        onSignedIn?.(persona, PERSONAS[persona].home);
      },
      onError: () =>
        sileo.error({ title: "Couldn't sign in", description: "Try again in a moment." }),
    });
  }

  const pending = switchPersona.isPending ? switchPersona.variables : null;
  return (
    <div className="flex flex-col gap-3">
      <Button
        aria-pressed={size === "compact" ? current === "seller" : undefined}
        busy={pending === "seller"}
        className="w-full"
        disabled={pending === "buyer"}
        icon={<Ticket aria-hidden className="size-5" />}
        onClick={() => choose("seller")}
        variant="peach"
      >
        {size === "large" ? "Demo Seller (Sam)" : "Switch to Sam Seller"}
      </Button>
      <Button
        aria-pressed={size === "compact" ? current === "buyer" : undefined}
        busy={pending === "buyer"}
        className="w-full"
        disabled={pending === "seller"}
        icon={<Mail aria-hidden className="size-5" />}
        onClick={() => choose("buyer")}
        variant="mint"
      >
        {size === "large" ? "Demo Buyer (Bea)" : "Switch to Bea Buyer"}
      </Button>
    </div>
  );
}
