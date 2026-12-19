import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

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
          "pv-focus pv-press pv-hit inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-[10px] border border-pv-line bg-pv-white px-3 text-sm font-semibold tracking-[-0.02em] text-pv-ink",
          className,
        )}
      >
        <Select.Value />
        <Select.Icon>
          <ChevronDown aria-hidden className="size-4" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner align="end" alignItemWithTrigger={false} className="z-50" sideOffset={8}>
          <Select.Popup className="border-pv-line bg-pv-white text-pv-ink ease-pv-out min-w-[220px] origin-[var(--transform-origin)] rounded-[18px] border p-2 shadow-xl transition-[scale,opacity] duration-150 data-[ending-style]:opacity-0 data-[ending-style]:duration-100 data-[starting-style]:opacity-0 motion-safe:data-[ending-style]:scale-95 motion-safe:data-[starting-style]:scale-95 motion-reduce:transition-none starting:opacity-0 motion-safe:starting:scale-95">
            <Select.List>
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  className="text-pv-note flex min-h-11 cursor-pointer items-center justify-between gap-6 rounded-[10px] px-3 font-semibold outline-none data-[highlighted]:bg-(--app-soft)"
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
