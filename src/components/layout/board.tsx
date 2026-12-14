import { Link } from "@tanstack/react-router";
import { ArrowRight, Lock, MailCheck, ShieldCheck, Ticket } from "lucide-react";
import type { ReactNode } from "react";

import { Page } from "~/components/layout/page";
import { buttonStyles } from "~/components/ui/button";
import { PageTitle } from "~/components/ui/status";

export function Board({
  title,
  description,
  rail,
  children,
}: {
  title: string;
  description: string;
  rail: ReactNode;
  children: ReactNode;
}) {
  return (
    <Page className="@container/board flex flex-col gap-7 py-8 md:w-[min(90%,1160px)] md:px-0 md:py-14">
      <div className="flex flex-col gap-3">
        <PageTitle>{title}</PageTitle>
        <p className="text-pv-muted text-pv-body md:text-pv-lead">{description}</p>
      </div>
      <div className="grid grid-cols-1 gap-8 @min-[1074px]/board:grid-cols-[minmax(0,1fr)_308px] @min-[1074px]/board:gap-[46px]">
        <div className="flex min-w-0 flex-col gap-5">{children}</div>
        <aside className="flex flex-col gap-6">{rail}</aside>
      </div>
    </Page>
  );
}

export function SellInvite() {
  return (
    <section className="bg-pv-peach rounded-pv-pass flex flex-col items-start gap-3 p-6">
      <h2 className="font-pv-serif text-[28px] leading-tight font-semibold tracking-[-0.04em] italic">
        Can't make it?
      </h2>
      <p>Share a link or list here. You keep 99% of the price.</p>
      <Link to="/create" className={buttonStyles("capsule", "rounded-pv-control")}>
        Sell a ticket <ArrowRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}

const STEPS = [
  {
    icon: MailCheck,
    title: "We check the receipt",
    body: "The original email must match the event and seat.",
  },
  {
    icon: Ticket,
    title: "You check the seat",
    body: "Compare the details in the ticket app before accepting.",
  },
  {
    icon: Lock,
    title: "Your payment is held",
    body: "If the ticket never arrives, you get a full refund after the waiting period.",
  },
];

export function BuyerGuide() {
  return (
    <section className="bg-pv-white rounded-pv-pass border-pv-line flex flex-col gap-5 border p-6">
      <ShieldCheck aria-hidden className="text-pv-fern size-8" />
      <h2 className="text-[23px] leading-tight font-extrabold tracking-[-0.04em]">
        How you're protected
      </h2>
      {STEPS.map(({ icon: Icon, title, body }) => (
        <div className="flex gap-3" key={title}>
          <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
          <div className="flex flex-col gap-1">
            <h3 className="font-bold">{title}</h3>
            <p className="text-pv-note text-pv-muted">{body}</p>
          </div>
        </div>
      ))}
    </section>
  );
}
