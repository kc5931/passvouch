import { Field } from "@base-ui/react/field";
import { Input } from "@base-ui/react/input";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";

interface TextFieldProps extends Omit<ComponentProps<typeof Input>, "className" | "size"> {
  label: ReactNode;
  error?: string | null;
  hint?: ReactNode;
  className?: string;
  inputClassName?: string;
  trailing?: ReactNode;
  leading?: ReactNode;
}

/** Visible label, 16px+ entry text, error text next to the control and tied to it by ID. */
export function TextField({
  label,
  error,
  hint,
  className,
  inputClassName,
  trailing,
  leading,
  ...inputProps
}: TextFieldProps) {
  return (
    <Field.Root className={cn("flex flex-col gap-2", className)} invalid={error ? true : undefined}>
      <Field.Label className="text-pv-body text-pv-ink font-bold tracking-[-0.02em]">
        {label}
      </Field.Label>
      <div className="relative flex items-center">
        {leading ? (
          <span className="text-pv-muted pointer-events-none absolute start-5">{leading}</span>
        ) : null}
        <Field.Control
          render={<Input {...inputProps} />}
          className={cn(
            "pv-focus h-12 w-full min-w-0 rounded-pv-control border-[1.5px] border-pv-edge bg-pv-white px-5 text-[16px] font-medium tracking-[-0.02em] text-pv-ink outline-none placeholder:text-pv-muted aria-[invalid=true]:border-(--app-wine) md:h-[52px]",
            leading && "ps-12",
            trailing && "pe-24",
            inputClassName,
          )}
        />
        {trailing ? <span className="absolute end-2 flex items-center">{trailing}</span> : null}
      </div>
      {hint ? (
        <Field.Description className="text-pv-small text-pv-muted">{hint}</Field.Description>
      ) : null}
      <Field.Error
        match={error ? true : undefined}
        className="text-pv-note font-semibold text-(--app-wine)"
      >
        {error}
      </Field.Error>
    </Field.Root>
  );
}
