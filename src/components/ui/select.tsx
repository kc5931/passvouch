import { Select } from "@base-ui/react/select";
import { Check, ChevronDown, ListFilter } from "lucide-react";

import { cn } from "~/lib/utils";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SortSelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onValueChange: (value: T) => void;
  className?: string;
}

/** A fixed set of orderings, so a Select rather than a Combobox. */
export function SortSelect<T extends string>({
  label,
  value,
  options,
  onValueChange,
  className,
}: SortSelectProps<T>) {
  return (
    <Select.Root
      items={options}
      onValueChange={(next) => {
        const match = options.find((option) => option.value === next);
        if (match) onValueChange(match.value);
      }}
      value={value}
    >
      <Select.Trigger
        aria-label={label}
        className={cn(
          "pv-focus pv-press pv-hit inline-flex min-h-11 items-center gap-3 rounded-pv-control px-2 text-pv-body font-semibold tracking-[-0.02em] text-pv-ink",
          className,
        )}
      >
        <ListFilter aria-hidden className="text-pv-muted size-5" />
        <Select.Value />
        <Select.Icon>
          <ChevronDown aria-hidden className="size-4" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner align="end" alignItemWithTrigger={false} className="z-50" sideOffset={8}>
          <Select.Popup className="border-pv-line bg-pv-white text-pv-ink ease-pv-out min-w-[220px] origin-[var(--transform-origin)] rounded-[18px] border p-2 shadow-xl transition-[transform,opacity] duration-[120ms] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[starting-style]:duration-[180ms] motion-reduce:transition-none">
            <Select.List>
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  className="text-pv-note data-[highlighted]:bg-pv-peach flex min-h-11 cursor-pointer items-center justify-between gap-6 rounded-[10px] px-3 font-semibold outline-none"
                  value={option.value}
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check aria-hidden className="text-pv-fern size-4" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
