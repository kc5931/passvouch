import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { useId } from "react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

interface LabeledSwitchProps {
  label: string;
  description: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
  className?: string;
}

/** The visible description changes with the state, so the on state is never color alone. */
export function LabeledSwitch({
  label,
  description,
  checked,
  disabled,
  onCheckedChange,
  className,
}: LabeledSwitchProps) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span id={labelId} className="text-pv-body font-bold tracking-[-0.02em]">
          {label}
        </span>
        <span id={descriptionId} className="text-pv-note text-pv-muted">
          {description}
        </span>
      </div>
      <BaseSwitch.Root
        aria-describedby={descriptionId}
        aria-labelledby={labelId}
        checked={checked}
        disabled={disabled}
        className="pv-focus pv-hit pv-press rounded-pv-round bg-pv-muted data-[checked]:bg-pv-fern relative inline-flex h-7 w-[46px] shrink-0 items-center p-[3px] transition-colors duration-150"
        onCheckedChange={onCheckedChange}
      >
        <BaseSwitch.Thumb className="ease-pv-out block size-[22px] rounded-full bg-white shadow-sm transition-transform duration-150 data-[checked]:translate-x-[18px] motion-reduce:transition-none" />
      </BaseSwitch.Root>
    </div>
  );
}
