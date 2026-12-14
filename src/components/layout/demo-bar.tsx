import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { sileo } from "sileo";

import { PERSONAS, personaOf, useDemoMode, useMe, useSwitchPersona } from "~/lib/auth";
import type { Persona } from "~/lib/auth";
import { cn } from "~/lib/utils";

/** Slim strip that lets testers swap between the two sample people in one tap. */
export function DemoBar() {
  const demo = useDemoMode();
  const { data } = useMe();
  const queryClient = useQueryClient();
  const router = useRouter();
  const switchPersona = useSwitchPersona();
  if (!demo) return null;
  const current = personaOf(data?.user?.name);

  function choose(persona: Persona) {
    if (persona === current || switchPersona.isPending) return;
    switchPersona.mutate(persona, {
      onSuccess: () => {
        void (async () => {
          await queryClient.refetchQueries({ type: "active" });
          await router.invalidate();
          sileo.success({ title: `Signed in as ${PERSONAS[persona].name}` });
        })();
      },
      onError: () =>
        sileo.error({ title: "Couldn't switch people", description: "Try again in a moment." }),
    });
  }

  return (
    <div className="bg-pv-recess text-pv-note" data-demo-bar>
      <div className="mx-auto flex min-h-11 w-full max-w-[1208px] flex-wrap items-center justify-between gap-x-2 px-5 py-1.5 md:px-6">
        <p className="text-pv-muted font-semibold tracking-[-0.01em]">
          Demo<span className="hidden sm:inline"> mode: sample tickets and test dollars</span>
        </p>
        <fieldset
          aria-label="Demo person"
          className="m-0 flex min-w-0 items-center gap-1.5 border-0 p-0"
        >
          {(["seller", "buyer"] as const).map((persona) => (
            <button
              key={persona}
              aria-label={PERSONAS[persona].name}
              aria-pressed={current === persona}
              className={cn(
                "pv-focus pv-hit pv-press relative inline-flex min-h-8 items-center rounded-pv-round px-3 text-pv-small font-bold tracking-[-0.01em] disabled:opacity-60",
                current === persona
                  ? "bg-pv-ink text-pv-paper border border-transparent"
                  : "border-pv-line bg-pv-paper/70 text-pv-ink hover:bg-pv-ink/10 border",
              )}
              disabled={switchPersona.isPending}
              onClick={() => choose(persona)}
              type="button"
            >
              {PERSONAS[persona].name}
            </button>
          ))}
        </fieldset>
      </div>
    </div>
  );
}
