import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { HowItWorks, PriceComparison, TrustQuestions } from "~/components/home/sections";
import { buttonStyles } from "~/components/ui/button";
import { Modal } from "~/components/ui/dialog";
import { useHealth } from "~/lib/auth";
import { cn } from "~/lib/utils";

const TOPICS = {
  how: "How swaps work",
  fees: "Fees",
  questions: "Common questions",
};
type Topic = keyof typeof TOPICS;
const SHORTCUT =
  "pv-focus pv-press pv-hit relative flex items-center gap-1.5 text-[15px] font-[630] hover:underline underline-offset-4";
const LINKS =
  "border-pv-line flex min-h-[54px] items-center justify-center gap-4 border-t sm:gap-5";

export const SELL_STYLE = cn(
  "bg-(--wallet-sale)",
  "md:bg-(--wallet-sale)",
  "text-(--app-carbon) md:text-(--app-carbon) px-[18px] text-base md:text-base font-[650] min-h-11",
);

function HelpActions({ topic, onClose }: { topic: Topic; onClose: () => void }) {
  return (
    <div className={cn("flex flex-wrap gap-[11px]", topic === "fees" ? "mt-[22px]" : "mt-1.5")}>
      <Link
        className={buttonStyles(
          "primary",
          "min-h-12 flex-[1.12_1_150px] px-2 text-base md:text-base",
        )}
        to="/browse"
        onClick={onClose}
      >
        Browse tickets <ArrowRight aria-hidden className="size-[18px]" />
      </Link>
      <Link
        className={buttonStyles("primary", cn(SELL_STYLE, "min-h-12 flex-[1_1_144px] px-2"))}
        to="/create"
        onClick={onClose}
      >
        <Plus aria-hidden className="size-[18px]" /> Sell a ticket
      </Link>
    </div>
  );
}
export function HelpButton({
  topic: initial,
  className,
  children,
}: {
  topic: Topic;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState(initial);
  const demo = useHealth().data?.timerProfile === "demo";

  function onClose() {
    setOpen(false);
  }

  function shortcut(next: Topic) {
    return (
      <button
        className={SHORTCUT}
        type="button"
        onClick={(event) => {
          const dialog = event.currentTarget.closest<HTMLElement>('[role="dialog"]');
          dialog?.scrollTo({ top: 0 });
          dialog?.focus();
          setTopic(next);
        }}
      >
        {TOPICS[next]}
        <ChevronRight aria-hidden className="size-4" />
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setTopic(initial);
          setOpen(true);
        }}
        className={cn("pv-focus pv-press", className)}
      >
        {children}
      </button>
      <Modal
        open={open}
        title={TOPICS[topic]}
        className={topic === "questions" ? "md:w-[580px]" : "md:w-[554px]"}
        onOpenChange={setOpen}
      >
        <div key={topic} className="flex flex-col">
          {topic === "how" ? (
            <HowItWorks />
          ) : topic === "fees" ? (
            <PriceComparison />
          ) : (
            <TrustQuestions />
          )}
          {demo && topic !== "fees" ? (
            <p className="text-pv-muted mt-3 text-sm">
              These times apply to demo swaps. Check your swap for the exact deadline.
            </p>
          ) : null}
          {topic !== "fees" ? (
            <div className={cn(LINKS, topic === "how" ? "mt-5" : "mt-1")}>
              {shortcut(topic === "how" ? "fees" : "how")}
              <span className="bg-pv-line h-[17px] w-px" aria-hidden />
              {shortcut(topic === "how" ? "questions" : "fees")}
            </div>
          ) : null}
          {topic !== "questions" ? <HelpActions topic={topic} onClose={onClose} /> : null}
        </div>
      </Modal>
    </>
  );
}

export function HomeHelpLinks() {
  return (
    <>
      <HelpButton topic="questions" className={cn(SHORTCUT, "hidden text-base md:flex")}>
        {TOPICS.questions}
      </HelpButton>
      <HelpButton topic="fees" className={cn(SHORTCUT, "hidden text-base md:flex")}>
        {TOPICS.fees}
      </HelpButton>
    </>
  );
}

export function MobileHelpLinks() {
  return (
    <div className={cn(LINKS, "mt-[18px] md:hidden")}>
      <HelpButton topic="fees" className={SHORTCUT}>
        {TOPICS.fees}
        <ChevronRight aria-hidden className="size-4" />
      </HelpButton>
      <span className="bg-pv-line h-[17px] w-px" aria-hidden />
      <HelpButton topic="questions" className={SHORTCUT}>
        {TOPICS.questions}
        <ChevronRight aria-hidden className="size-4" />
      </HelpButton>
    </div>
  );
}
