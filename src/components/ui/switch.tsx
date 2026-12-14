import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { useId } from "react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

interface LabeledSwitchProps {
  label: string;
  description: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  className?: string;
}

/** The visible description changes with the state, so the on state is never color alone. */
export function LabeledSwitch({
  label,
  description,
  checked,
  onCheckedChange,
  className,
}: LabeledSwitchProps) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="flex min-w-0 flex-col gap-1">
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
        className="pv-focus pv-hit pv-press rounded-pv-round bg-pv-edge data-[checked]:bg-pv-fern relative mt-1 inline-flex h-8 w-14 shrink-0 items-center p-1 transition-colors duration-150"
        onCheckedChange={onCheckedChange}
      >
        <BaseSwitch.Thumb className="bg-pv-white ease-pv-out data-[checked]:bg-pv-on-fern block size-6 rounded-full shadow-sm transition-transform duration-150 data-[checked]:translate-x-6 motion-reduce:transition-none" />
      </BaseSwitch.Root>
    </div>
  );
}
