import { Button as BaseButton } from "@base-ui/react/button";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";

export type ButtonVariant =
  | "caution"
  | "primary"
  | "secondary"
  | "quiet"
  | "capsule"
  | "peach"
  | "mint"
  | "link";

const VARIANTS: Record<ButtonVariant, string> = {
  caution: "min-h-11 px-4 bg-pv-peach text-pv-action font-bold text-pv-note hover:brightness-95",
  primary:
    "min-h-[48px] px-5 bg-pv-ink text-pv-paper md:bg-pv-action md:text-pv-on-action text-base md:text-[17px] font-bold tracking-[-0.025em] shadow-sm hover:brightness-[1.06]",
  secondary:
    "min-h-[48px] px-5 border border-pv-edge bg-transparent text-pv-ink text-base md:text-[17px] font-bold tracking-[-0.025em] hover:bg-pv-ink/5",
  quiet:
    "min-h-11 px-2 text-pv-muted text-pv-note font-semibold underline underline-offset-4 decoration-pv-edge hover:text-pv-ink",
  link: "min-h-11 px-1 text-pv-ink text-pv-note font-semibold hover:text-pv-action",
  capsule:
    "h-11 rounded-pv-round px-5 bg-pv-ink text-pv-paper text-pv-note font-bold tracking-[-0.015em] hover:opacity-90",
  peach: "min-h-[48px] px-5 bg-pv-peach text-pv-ink text-pv-body font-bold hover:brightness-[0.98]",
  mint: "min-h-[48px] px-5 bg-pv-mint text-pv-ink text-pv-body font-bold hover:brightness-[0.98]",
};

const BASE =
  "pv-focus inline-flex select-none items-center justify-center gap-2 rounded-pv-control text-center leading-none [-webkit-tap-highlight-color:transparent] aria-disabled:cursor-not-allowed aria-disabled:opacity-60 disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Class list for a button look. Use it on a router `Link` for navigation that should look like a
 * button.
 */
export function buttonStyles(
  variant: ButtonVariant = "primary",
  className?: string,
  attached = false,
): string {
  const press = attached
    ? "transition-[filter,background-color] duration-100 ease-pv-out focus-visible:-outline-offset-4 active:not-aria-disabled:brightness-90"
    : "pv-press";
  return cn(BASE, VARIANTS[variant], press, className);
}

interface ButtonProps extends Omit<ComponentProps<typeof BaseButton>, "className"> {
  variant?: ButtonVariant;
  className?: string;
  attached?: boolean;
  busy?: boolean;
  icon?: ReactNode;
}

/** Busy keeps the width stable, swaps the icon for a spinner and ignores repeat taps. */
export function Button({
  variant = "primary",
  className,
  attached = false,
  busy = false,
  icon,
  children,
  disabled,
  onClick,
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      {...props}
      aria-busy={busy || undefined}
      aria-disabled={busy || disabled || undefined}
      className={buttonStyles(variant, cn(busy && "cursor-progress", className), attached)}
      disabled={busy || disabled}
      focusableWhenDisabled
      onClick={(event) => {
        if (busy || disabled) return;
        onClick?.(event);
      }}
    >
      {busy ? (
        <LoaderCircle aria-hidden className="size-[18px] animate-spin motion-reduce:animate-none" />
      ) : (
        icon
      )}
      {children}
    </BaseButton>
  );
}
