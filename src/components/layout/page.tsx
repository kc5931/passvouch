import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { buttonStyles } from "~/components/ui/button";
import { TicketGlyph } from "~/components/ui/icons";
import { Skeleton } from "~/components/ui/status";
import { useMe } from "~/lib/auth";
import { cn } from "~/lib/utils";

const WIDTH = {
  wide: "max-w-[1208px]",
  narrow: "max-w-[940px]",
} as const;

export function Page({
  width = "wide",
  className,
  children,
}: {
  width?: keyof typeof WIDTH;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full px-5 md:px-6", WIDTH[width], className)}>{children}</div>
  );
}

export function TaskLayout({
  pass,
  panel,
  artRight = false,
  compact = false,
  poster = false,
}: {
  pass: ReactNode;
  panel: ReactNode;
  artRight?: boolean;
  compact?: boolean;
  poster?: boolean;
}) {
  return (
    <div className="@container/flow mx-auto w-full max-w-[1152px] px-3 py-5 sm:px-6 md:py-12">
      <div className="bg-pv-white border-pv-line grid grid-cols-1 overflow-clip rounded-[24px] border @min-[920px]/flow:min-h-[630px] @min-[920px]/flow:grid-cols-2">
        <div
          className={cn(
            "relative isolate flex min-w-0 items-center justify-center bg-(--bo-red)",
            artRight && "order-last",
            compact && "bg-(--bo-stage)",
            compact && "hidden @min-[920px]/flow:flex",
            !poster && "px-4 py-5 @min-[920px]/flow:px-10 @min-[920px]/flow:py-12",
          )}
        >
          <Arena quiet={compact} />
          {poster ? (
            pass
          ) : (
            <div className="w-full max-w-[302px] @min-[920px]/flow:max-w-[400px]">{pass}</div>
          )}
        </div>
        <div className="flex min-w-0 flex-col justify-center px-5 py-[26px] [overflow-wrap:anywhere] @min-[920px]/flow:px-12 @min-[920px]/flow:py-11">
          {panel}
        </div>
      </div>
    </div>
  );
}

export function Arena({ quiet = false }: { quiet?: boolean }) {
  return (
    <img
      alt=""
      className={cn(
        "absolute inset-0 -z-10 size-full object-cover",
        quiet && "opacity-[0.14] mix-blend-luminosity",
      )}
      src="/images/arena-graded.jpg"
    />
  );
}

export function Poster({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="text-pv-cream flex min-h-60 w-full flex-col justify-end gap-4 self-stretch bg-linear-to-t from-black/85 via-black/50 to-transparent p-7 @min-[920px]/flow:p-12">
      <p className="font-pv-mono text-xs font-semibold tracking-[0.14em] uppercase">{label}</p>
      <p className="font-pv-serif text-[38px] leading-[1.04] font-[560] tracking-[-0.04em] text-balance italic @min-[920px]/flow:text-[60px]">
        {children}
      </p>
    </div>
  );
}

export function EmptyNotice({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3 py-16 text-center", className)}>
      <TicketGlyph className="text-pv-action size-14 -rotate-6" />
      <h2 className="text-[28px] font-extrabold tracking-[-0.045em]">{title}</h2>
      <p className="text-pv-body text-pv-muted max-w-[36ch]">{body}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/** Gate for pages that need a session. Signed-out visitors get a sign-in path back to this page. */
export function RequireSession({ children, reason }: { children: ReactNode; reason: string }) {
  const { data, isPending } = useMe();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useRouterState({ select: (state) => state.location.searchStr });
  if (isPending)
    return (
      <Page className="py-16" width="narrow">
        <div aria-busy className="flex flex-col gap-4">
          <Skeleton className="h-12 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      </Page>
    );
  if (data?.user) return children;
  return (
    <Page width="narrow">
      <EmptyNotice
        action={
          <Link
            className={buttonStyles("primary")}
            search={{ next: `${pathname}${search}` }}
            to="/sign-in"
          >
            Sign in
          </Link>
        }
        body={reason}
        title="Sign in to continue"
      />
    </Page>
  );
}
