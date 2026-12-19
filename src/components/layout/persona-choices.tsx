import { ArrowRight, Check, ChevronRight, LoaderCircle } from "lucide-react";

import { TicketStub } from "~/components/ticket/browse-art";
import { TicketPrint } from "~/components/ticket/print";
import { buttonStyles } from "~/components/ui/button";
import { PERSONAS, personaOf, useMe, useSwitchPersona } from "~/lib/auth";
import type { Persona } from "~/lib/auth";
import { cn } from "~/lib/utils";

export function SignInArt() {
  return (
    <div
      aria-hidden
      className="relative mx-auto aspect-[260/139] w-[min(260px,89%)] md:w-full md:max-w-[490px]"
    >
      <TicketStub
        className="start-[2%] top-[11%] w-[58%] -rotate-[14deg]"
        variant="sun"
        printClass="start-[30%] top-1/2 -translate-y-1/2"
      />
      <TicketStub
        className="end-[2%] bottom-[9%] w-[61%] rotate-[10deg]"
        variant="flower"
        printClass="start-[30%] top-1/2 -translate-y-1/2"
      />
    </div>
  );
}

interface PersonaChoicesProps {
  disabled?: boolean;
  onSignedIn?: (persona: Persona, home: string) => void;
  size?: "large" | "compact" | "inline";
}

export function PersonaChoices({
  onSignedIn,
  size = "large",
  disabled = false,
}: PersonaChoicesProps) {
  const switchPersona = useSwitchPersona();
  const { data } = useMe();
  const current = personaOf(data?.user?.name);
  const compact = size === "compact";
  const detailed = size === "large";
  function choose(persona: Persona) {
    if (disabled || switchPersona.isPending || (compact && current === persona)) return;
    switchPersona.mutate(persona, {
      onSuccess: () => {
        onSignedIn?.(persona, PERSONAS[persona].home);
      },
    });
  }
  return (
    <>
      {" "}
      <div
        className={cn(
          "flex",
          compact
            ? "gap-[3px] rounded-[13px] bg-(--app-soft) p-1"
            : detailed
              ? "flex-col gap-3"
              : "gap-2.5",
        )}
      >
        {(["seller", "buyer"] as const).map((persona) => {
          const active = compact && current === persona;
          const busy = switchPersona.isPending && switchPersona.variables === persona;
          const seller = persona === "seller";
          const label = compact
            ? PERSONAS[persona].name
            : `${seller ? "Sell" : "Buy"} as ${PERSONAS[persona].first}`;
          return (
            <button
              key={persona}
              type="button"
              disabled={disabled}
              aria-busy={busy || undefined}
              aria-disabled={switchPersona.isPending || active || undefined}
              aria-pressed={compact ? active : undefined}
              className={cn(
                "pv-focus pv-press pv-hit relative flex items-center gap-2",
                compact
                  ? "min-h-[39px] flex-1 justify-center rounded-[9px] text-[15px] leading-tight font-[535] text-pv-muted hover:text-pv-ink aria-pressed:bg-pv-white aria-pressed:font-[655] aria-pressed:text-pv-ink aria-pressed:shadow-sm md:min-h-[42px]"
                  : detailed
                    ? "gap-[14px] rounded-[19px] bg-(--app-soft) p-3 pe-4 text-start hover:brightness-95"
                    : buttonStyles("secondary", "flex-1 px-1 text-base md:text-base"),
              )}
              onClick={() => choose(persona)}
            >
              {detailed ? (
                <TicketPrint
                  title={label}
                  variant={seller ? "flower" : "sun"}
                  className={cn(
                    "size-[51px] shrink-0 rounded-[13px] md:size-[60px]",
                    seller ? "bg-(--app-salmon)" : "bg-(--app-peacock)",
                  )}
                />
              ) : null}
              {active ? <Check aria-hidden className="size-4" /> : null}
              {detailed ? (
                <span className="flex flex-1 flex-col gap-0.5">
                  <strong className="text-[17px] font-[660] md:text-[19px]">{label}</strong>
                  <span className="text-pv-muted text-[15px] md:text-base">
                    {seller ? "List a sample ticket" : "Browse sample tickets"}
                  </span>
                </span>
              ) : (
                label
              )}
              {busy ? (
                <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
              ) : detailed ? (
                <ChevronRight aria-hidden className="size-[17px]" />
              ) : compact ? null : (
                <ArrowRight aria-hidden className="size-[17px]" />
              )}
            </button>
          );
        })}
      </div>{" "}
      {switchPersona.isError ? (
        <p role="alert" className="text-(--app-wine)">
          We couldn’t sign you in. Try again.
        </p>
      ) : null}
    </>
  );
}
