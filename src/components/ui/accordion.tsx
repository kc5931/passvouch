import { Accordion } from "@base-ui/react/accordion";
import { Plus, Minus } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

export interface FaqItem {
  question: string;
  answer: ReactNode;
}

/** Independent items, with the receipt explanation open. The question is the whole trigger. */
export function FaqAccordion({
  items,
  className,
}: {
  items: readonly FaqItem[];
  className?: string;
}) {
  return (
    <Accordion.Root
      defaultValue={items[0] ? [items[0].question] : []}
      className={cn("flex flex-col", className)}
      multiple
    >
      {items.map((item) => (
        <Accordion.Item
          value={item.question}
          key={item.question}
          className="border-pv-line border-b first:border-t"
        >
          <Accordion.Header>
            <Accordion.Trigger className="pv-focus group text-pv-body flex min-h-[64px] w-full items-center justify-between gap-4 py-4 text-start font-bold tracking-[-0.02em]">
              {item.question}
              <Plus aria-hidden className="size-5 shrink-0 group-aria-expanded:hidden" />
              <Minus aria-hidden className="hidden size-5 shrink-0 group-aria-expanded:block" />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel className="text-pv-body text-pv-muted ease-pv-out h-[var(--accordion-panel-height)] overflow-hidden transition-[height] duration-150 data-[ending-style]:h-0 data-[starting-style]:h-0 motion-reduce:transition-none">
            <div className="max-w-[41ch] pb-5 leading-[1.45]">{item.answer}</div>
          </Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
