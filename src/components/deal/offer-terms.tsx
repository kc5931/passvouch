import { CircleDollarSign, Clock, LockKeyhole } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { useHealth } from "~/lib/auth";
import { formatTransferWindow, pluralize } from "~/lib/format";
import { TIMER_PROFILES } from "~/shared/deal-status";
import type { DealViewT } from "~/shared/schemas";

function Term({ Icon, title, body }: { Icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="flex gap-3 md:gap-3.5">
      <span className="grid size-[37px] shrink-0 place-items-center rounded-xl bg-(--app-glass) text-(--app-lilac) md:size-[42px]">
        <Icon aria-hidden className="size-[18px] md:size-5" />
      </span>
      <div>
        <h3 className="leading-tight font-bold tracking-[-0.025em] md:text-lg">{title}</h3>
        <p className="text-pv-muted mt-1 text-[15px] leading-[1.4] md:text-base">{body}</p>
      </div>
    </div>
  );
}

function duration(seconds: number) {
  return seconds % 60 === 0 ? formatTransferWindow(seconds) : pluralize(seconds, "second");
}

export function BuyingTerms({ deal, checkout = false }: { deal: DealViewT; checkout?: boolean }) {
  const { data } = useHealth();
  const profile = data?.timerProfile ? TIMER_PROFILES[data.timerProfile] : null;
  const transfer = duration(deal.transferWindowSeconds);
  const review = profile ? duration(profile.inspectWindow) : null;
  const grace = profile ? duration(profile.settlementGrace) : null;
  const seller = deal.sellerFirstName || "The seller";
  const title =
    checkout && review
      ? `${transfer} to transfer, ${review} to check the seat`
      : "We hold your payment";
  const first =
    checkout && review
      ? `${seller}’s timer starts when you pay. Yours starts when the ticket is marked sent.`
      : `${seller} has ${transfer} to send the ticket after you pay. Once it’s marked sent, ${review ? `you have ${review} to check the seat` : "check the seat"}.`;
  const dispute = profile
    ? ` If we verify you accepted the ticket, you have ${duration(profile.challengeWindow)} from then to report a wrong seat.`
    : "";
  const name = deal.sellerFirstName || "the seller";
  const refund = grace
    ? `Unless ${name} proves you accepted, request a full refund ${grace} after the transfer deadline, or ${grace} after the seat check ends if marked sent.`
    : "Unless the seller proves you accepted, you can request a full refund after the waiting period shown in your swap.";
  return (
    <section
      className="grid gap-[17px] [overflow-wrap:anywhere] md:gap-6"
      aria-label="How payment works"
    >
      <Term
        Icon={checkout ? Clock : LockKeyhole}
        title={title}
        body={`${first} Don’t accept a different seat.${dispute}`}
      />
      <Term Icon={CircleDollarSign} title="If the ticket never arrives" body={refund} />
    </section>
  );
}
