import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

export interface PillOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  description?: string;
}

interface PillGroupProps<T extends string> {
  label: string;
  value: T;
  options: readonly PillOption<T>[];
  onValueChange: (value: T) => void;
  className?: string;
  /** `segmented` joins the options into one capsule track. */
  variant?: "pills" | "segmented";
  /** Stretches segmented options to share the track equally. */
  fill?: boolean;
}

/** Single selection with one tab stop per group and arrow-key movement. */
export function PillGroup<T extends string>({
  label,
  value,
  options,
  onValueChange,
  className,
  variant = "pills",
  fill,
}: PillGroupProps<T>) {
  const segmented = variant === "segmented";
  return (
    <RadioGroup
      aria-label={label}
      className={cn(
        "flex flex-wrap gap-2",
        segmented && "gap-0 rounded-pv-control bg-pv-recess p-1",
        className,
      )}
      onValueChange={(next) => {
        const match = options.find((option) => option.value === next);
        if (match) onValueChange(match.value);
      }}
      value={value}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          aria-label={option.description}
          className={cn(
            "pv-focus pv-press pv-hit inline-flex min-h-11 cursor-pointer select-none items-center justify-center rounded-pv-round px-3 md:px-4 text-pv-note font-bold tracking-[-0.015em] text-pv-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
            segmented
              ? "rounded-[9px] px-2 md:px-3 flex-1 data-[checked]:bg-pv-ink data-[checked]:text-pv-paper"
              : "border-[1.5px] border-pv-edge hover:bg-pv-ink/5 data-[checked]:border-pv-ink data-[checked]:bg-pv-ink data-[checked]:text-pv-paper",
            fill && "flex-1",
          )}
          disabled={option.disabled}
          value={option.value}
        >
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
