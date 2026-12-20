import { TicketPrint } from "~/components/ticket/print";
import { FaqAccordion } from "~/components/ui/accordion";
import { useHealth, useDemoAccess } from "~/lib/auth";
import { formatTransferWindow } from "~/lib/format";
import { formatDollars } from "~/lib/money";
import { cn } from "~/lib/utils";
import {
  BPS,
  COMPARISON_FEE_BPS,
  DEFAULT_PRIVATE_TRANSFER_WINDOW_SECONDS,
  DEFAULT_PUBLIC_TRANSFER_WINDOW_SECONDS,
  FEE_BPS,
  priceBreakdown,
  TIMER_PROFILES,
} from "~/shared/deal-status";

function useTimers() {
  return TIMER_PROFILES[useHealth().data?.timerProfile ?? "standard"];
}
const publicWindow = formatTransferWindow(DEFAULT_PUBLIC_TRANSFER_WINDOW_SECONDS);
const privateWindow = formatTransferWindow(DEFAULT_PRIVATE_TRANSFER_WINDOW_SECONDS);
export const SELLER_FEE = `Seller fee (${(FEE_BPS * 100) / BPS}%)`;

export function HowItWorks() {
  const personal = useDemoAccess() === "personal";
  const timers = useTimers();
  const inspection = formatTransferWindow(timers.inspectWindow);
  const steps = [
    {
      title: "We check the receipt",
      body: personal
        ? "Choose a sample receipt. We check the event and seat before you list the ticket."
        : "We match the event and seat to the seller’s order email. That doesn’t prove they still own the ticket.",
      color: "bg-(--app-lemon) text-(--app-carbon)",
    },
    {
      title: "The buyer pays",
      body: personal
        ? "Open the link with a second test account. We hold the test payment until the seller marks the sample ticket sent and the buyer confirms."
        : "We hold the listed price while the seller sends the ticket through Ticketmaster or AXS.",
      color: "bg-(--app-sky) text-(--app-royal)",
    },
    {
      title: "The buyer checks the seat",
      body: `Once the seller marks it sent, the buyer has ${inspection} to check the event, date, section, row and seat before accepting.`,
      color: "bg-(--app-pistachio) text-(--app-peacock)",
    },
    {
      title: "The seller gets paid",
      body: personal
        ? "The buyer confirms the seat to release the test funds. The seller can also start a review with a sample acceptance email."
        : `The buyer accepts in the ticket app and confirms here to pay the seller. If the seller proves acceptance instead, we start a ${timers.challengeWindow / 60}‑minute review.`,
      color: "bg-(--app-rose) text-(--app-purple)",
    },
  ];

  return (
    <ol className="flex flex-col gap-5">
      {steps.map(({ title, body, color }, index) => (
        <li
          className="not-last:before:bg-pv-line relative flex gap-[13px] not-last:before:absolute not-last:before:start-[15px] not-last:before:top-7 not-last:before:-bottom-6 not-last:before:w-0.5"
          key={title}
        >
          <span
            aria-hidden
            className={cn(
              "relative grid size-8 shrink-0 place-items-center rounded-full font-[670]",
              color,
            )}
          >
            {index + 1}
          </span>
          <div className="flex flex-col gap-[5px]">
            <h3 className="text-[18px] leading-[1.13] font-[665] tracking-[-0.016em] md:text-xl">
              {title}
            </h3>
            <p className="text-pv-muted leading-[1.39] text-pretty md:text-[17px]">{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function MoneyRow({
  label,
  cents,
  total = false,
}: {
  label: string;
  cents: number;
  total?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-2 md:text-[17px]",
        total && "font-[645]",
      )}
    >
      <dt className={total ? undefined : "text-pv-muted"}>{label}</dt>
      <dd
        className={
          total
            ? "text-[21px] leading-[1.13] font-[680] md:text-2xl"
            : "text-[17px] leading-[1.38] font-[620] md:text-lg"
        }
      >
        {formatDollars(cents)}
      </dd>
    </div>
  );
}

export function PriceComparison() {
  const { priceCents, feeCents, sellerPayoutCents, comparisonFeeCents, savingsCents } =
    priceBreakdown(32_000);
  const percent = (COMPARISON_FEE_BPS * 100) / BPS;
  return (
    <div className="flex flex-col gap-[19px]">
      <div className="relative isolate flex flex-col gap-1 overflow-hidden rounded-[17px] bg-(--app-salmon) px-[15px] py-[13px] pe-23 text-(--app-carbon)">
        <TicketPrint
          title="Example ticket"
          variant="flower"
          className="absolute -end-2.5 -top-1.5 -z-10 size-[min(103px,26vw)] md:size-[107px]"
        />
        <span className="text-sm font-[585]">Example ticket</span>
        <strong className="text-[21px] leading-tight font-[670]">One assigned seat</strong>
        <span className="text-[15px] font-[555]">{formatDollars(priceCents)} list price</span>
      </div>
      <dl className="flex flex-col gap-[7px]">
        <MoneyRow label="Ticket price" cents={priceCents} />
        <MoneyRow label="Buyer fee" cents={0} />
        <MoneyRow label="Buyer pays" cents={priceCents} total />
        <MoneyRow label={SELLER_FEE} cents={feeCents} />
        <MoneyRow label="Seller gets" cents={sellerPayoutCents} total />
      </dl>
      <section className="border-pv-line flex flex-col gap-2 border-t pt-[18px]">
        <h3 className="text-xl font-[665] tracking-[-0.016em] md:text-[22px]">
          How the fees compare
        </h3>
        <p className="text-pv-muted text-[15px] text-pretty md:text-base">
          With a hypothetical {percent}% buyer fee, this ticket would cost{" "}
          {formatDollars(priceCents + comparisonFeeCents)}. Actual fees vary.
        </p>
        <dl className="flex flex-col gap-1.5 pt-1.5">
          <MoneyRow label="Buyer would save" cents={comparisonFeeCents} total />
          <MoneyRow label="Combined fee difference" cents={savingsCents} />
        </dl>
        <p className="text-pv-muted text-[15px] text-pretty md:text-base">
          We subtract the {formatDollars(feeCents)} seller fee from the{" "}
          {formatDollars(comparisonFeeCents)} the buyer would save.
        </p>
      </section>
    </div>
  );
}

export function TrustQuestions() {
  const demo = useDemoAccess();
  const timers = useTimers();
  const review = formatTransferWindow(timers.challengeWindow);
  const grace =
    timers.settlementGrace < 60
      ? `${timers.settlementGrace} seconds`
      : formatTransferWindow(timers.settlementGrace);
  const inspection =
    timers.inspectWindow >= 3600
      ? `${timers.inspectWindow / 3600}‑hour`
      : `${timers.inspectWindow / 60}‑minute`;
  const questions = [
    {
      question: "What does PassVouch verify?",
      answer:
        demo === "personal"
          ? "We check the event and seat in a sample receipt. Test accounts use sample tickets and test funds only."
          : "“Receipt verified” means we checked the event and seat in the original order email. It doesn’t prove the seller still owns the ticket. They must transfer it to you.",
    },
    {
      question: "When will my ticket arrive?",
      answer:
        demo === "personal"
          ? "The seller marks the sample ticket sent in My swaps. Check the seat from the buyer’s test account. No email will be sent."
          : demo === "shared"
            ? `Demo transfers use sample tickets. Switch to Sam in Account and mark the ticket sent by the deadline shown in your swap. Switch back to Bea to check the seat.`
            : `After payment, the seller sends your ticket in Ticketmaster or AXS and marks it sent here. Check your swap for the deadline. The default is ${publicWindow} for public listings and ${privateWindow} for private links. Sellers can choose a different window.`,
    },
    {
      question: "What if my ticket never arrives?",
      answer: (
        <>
          <p>
            We try to issue a full refund automatically unless the seller proves you accepted the
            ticket.
          </p>
          <p>
            <strong>Not marked sent</strong>
            <br />
            {grace} after the transfer deadline.
          </p>
          <p>
            <strong>Marked sent</strong>
            <br />
            {grace} after the {inspection} inspection ends.
          </p>
          <p>
            If your refund is still pending after that, you can request it in your swap. If we
            verify that you accepted the transfer, a review starts instead.
          </p>
        </>
      ),
    },
    {
      question: "What if I get the wrong seat?",
      answer: demo ? (
        `Choose Report a wrong seat in the swap and use the sample email. Don’t upload a personal email. Once a review starts, the sample must be verified within ${review}.`
      ) : (
        <>
          {" "}
          <p>Leave the transfer unaccepted and report the wrong seat in your swap.</p>
          <p>
            If you already accepted, upload the original acceptance email. We refund you if it
            proves you received a different seat for the same event at the email you used for the
            transfer.
          </p>
          <p>
            <strong>Once a review starts, we must verify your email within {review}.</strong> Upload
            it right away.
          </p>
        </>
      ),
    },
    {
      question: "How does a review work?",
      answer:
        demo === "personal"
          ? `Once we verify the seller’s sample acceptance email, the buyer has ${review} to prove a mismatch with a sample wrong-seat email. Otherwise, the seller can collect the test payment.`
          : demo === "shared"
            ? `Once Sam submits the sample acceptance email, Bea has ${review} to report a different seat with a sample email. Otherwise, Sam can collect the test payment.`
            : `If we verify the seller’s email proving you accepted the transfer, you have ${review} to prove a seat mismatch. We must verify your original acceptance email before time runs out. Otherwise, we can pay the seller.`,
    },
    {
      question: "Who can see my listing?",
      answer:
        "Anyone with your link can view the listing. If you list it publicly, fans can also find it in Browse. You can cancel before a buyer pays.",
    },
  ];

  return <FaqAccordion items={questions} />;
}
