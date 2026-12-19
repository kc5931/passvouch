import { TicketPrint } from "~/components/ticket/print";
import { LogoMark } from "~/components/ui/icons";
import { cn } from "~/lib/utils";

const printBackground = {
  flower: "bg-(--app-salmon)",
  sun: "bg-(--app-peacock)",
  star: "bg-(--app-royal)",
};

export function TicketStub({
  variant,
  className,
  printClass,
}: {
  variant: keyof typeof printBackground;
  className: string;
  printClass: string;
}) {
  return (
    <div
      className={cn(
        "absolute aspect-[100/59] overflow-hidden rounded-[14px] [mask:radial-gradient(circle_at_0_50%,transparent_5.5%,black_5.9%)_left/51%_100%_no-repeat,radial-gradient(circle_at_100%_50%,transparent_5.5%,black_5.9%)_right/51%_100%_no-repeat]",
        printBackground[variant],
        className,
      )}
    >
      <span className="absolute inset-y-0 start-[21%] border-r-2 border-dashed border-white/45" />
      <TicketPrint
        title=""
        variant={variant}
        className={cn("absolute aspect-square w-[74%] h-auto", printClass)}
      />
    </div>
  );
}

export function BrowseSpot({ kind }: { kind: "error" | "sell" | "search" }) {
  const sell = kind === "sell";
  return (
    <div
      aria-hidden
      className="h-[154px] md:h-[197px] [@media(680px<height<=720px)]:h-[108px] [@media(max-height:680px)]:h-[68px]"
    >
      <div className="relative h-[138px] w-[190px] origin-top md:scale-[1.28] [@media(680px<height<=720px)]:scale-70 [@media(max-height:680px)]:scale-45">
        <TicketStub
          className="top-[21px] left-[9px] w-[143px] -rotate-12"
          variant={kind === "search" ? "flower" : sell ? "sun" : "star"}
          printClass="top-1/2 left-[29%] -translate-y-1/2"
        />
        {kind === "search" ? (
          <svg
            className="absolute right-0.5 bottom-0.5 size-[86px] drop-shadow-[0_4px_3px_#12103d2a]"
            viewBox="0 0 86 86"
            fill="none"
            stroke="#191632"
            strokeLinecap="round"
          >
            <path d="M53 53 76 76" stroke="#d8f281" strokeWidth="20" />
            <path d="M53 53 76 76" strokeWidth="13" />
            <circle cx="35" cy="35" r="30" stroke="#d8f281" strokeWidth="9" fill="#dbfffa51" />
            <circle cx="35" cy="35" r="29" strokeWidth="5" />
            <path d="M17 32a18 18 0 0 1 13-14" stroke="#fff" strokeWidth="4" />
          </svg>
        ) : (
          <svg
            className="absolute right-1.5 bottom-1 size-[73px] drop-shadow-[0_3px_3px_#1618382e]"
            viewBox="0 0 76 76"
            stroke="#191632"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          >
            <circle
              cx="38"
              cy="38"
              r="38"
              fill={sell ? "var(--app-lemon)" : "var(--app-rose)"}
              stroke="none"
            />
            <circle cx="38" cy="38" r="30" />
            <path d={sell ? "M38 22v32M22 38h32" : "M54 30a18 18 0 1 0 1.4 13M55 16v15H40"} />
          </svg>
        )}
      </div>
    </div>
  );
}

export function WalletSpot() {
  return (
    <div
      aria-hidden
      className="grid h-[222px] justify-center max-[360px]:h-[196px] md:h-[324px] md:w-[371px]"
    >
      <div className="relative h-[218px] w-[254px] origin-top max-[360px]:scale-[0.88] md:scale-[1.46]">
        <div className="absolute top-[77px] left-5 h-[131px] w-[214px] rounded-[22px] bg-[#16123e] shadow-[0_8px_20px_#130f3326]" />
        <TicketStub
          variant="flower"
          className="top-[11px] left-[65px] w-[156px] rotate-[9deg]"
          printClass="-top-1 left-[33%]"
        />
        <TicketStub
          variant="sun"
          className="top-[55px] left-[30px] w-[162px] -rotate-[10deg]"
          printClass="-top-[23px] left-[29%]"
        />
        <div className="absolute top-[111px] left-5 h-[97px] w-[214px] rounded-t-xl rounded-b-[22px] bg-[#39318d] shadow-[inset_0_2px_1px_#7667d0,0_-2px_7px_#19111f22]">
          <div className="absolute inset-2 rounded-t-[7px] rounded-b-[15px] border-[1.5px] border-dashed border-[#b2adf14c]" />
          <LogoMark className="absolute top-[31px] left-[26px] size-10 text-(--app-pistachio)" />
          <div className="absolute top-[27px] -right-1 h-[43px] w-[61px] rounded-l-[22px] rounded-r-[5px] bg-[#231e61] shadow-[inset_0_2px_1px_#7667d066,0_3px_4px_#16043420]">
            <div className="absolute top-[13px] left-3.5 size-[17px] rounded-full bg-(--app-lemon) shadow-[0_2px_2px_#15093759,inset_1px_1px_2px_#ffffffe6]" />
          </div>
        </div>
      </div>
    </div>
  );
}
