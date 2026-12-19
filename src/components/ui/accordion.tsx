import { Accordion } from "@base-ui/react/accordion";
import { Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";

export interface FaqItem {
  question: string;
  answer: ReactNode;
}

export function FaqAccordion({ items }: { items: readonly FaqItem[] }) {
  return (
    <Accordion.Root
      defaultValue={items[0] ? [items[0].question] : []}
      className="divide-pv-line flex flex-col divide-y"
    >
      {items.map(({ question, answer }) => (
        <Accordion.Item value={question} key={question}>
          <Accordion.Header>
            <Accordion.Trigger className="pv-focus group hover:text-pv-action flex min-h-[53px] w-full items-center justify-between gap-3 py-3 text-start text-base leading-tight font-[640] tracking-[-0.01em] md:min-h-14 md:text-lg">
              {question}
              <Plus aria-hidden className="size-[19px] shrink-0 group-aria-expanded:hidden" />
              <Minus
                aria-hidden
                className="hidden size-[19px] shrink-0 group-aria-expanded:block"
              />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel className="text-pv-muted ease-pv-out h-[var(--accordion-panel-height)] overflow-hidden transition-[height] duration-150 data-[ending-style]:h-0 data-[starting-style]:h-0 motion-reduce:transition-none">
            <div className="[&_strong]:text-pv-ink flex flex-col gap-[11px] pb-[18px] text-[15px] leading-[1.39] text-pretty md:text-base [&_strong]:font-[650]">
              {answer}
            </div>
          </Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
