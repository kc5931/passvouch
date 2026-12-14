import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { buttonStyles } from "~/components/ui/button";
import { TicketGlyph } from "~/components/ui/icons";
import { Skeleton } from "~/components/ui/status";
import { useMe } from "~/lib/auth";
import { cn } from "~/lib/utils";

const WIDTH = {
  wide: "max-w-[1152px]",
  narrow: "max-w-[940px]",
  form: "max-w-[460px]",
  task: "max-w-[1216px]",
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

/** Two columns of a transaction page. Stacks below 900px of usable width, keeping the mobile order. */
export function TaskLayout({ pass, panel }: { pass: ReactNode; panel: ReactNode }) {
  return (
    <div className="pv-container mx-auto w-full max-w-[1216px] px-5 md:px-6">
      <div className="flex min-h-[min(732px,calc(100dvh-164px))] flex-col justify-center gap-8 py-8 @[900px]:grid @[900px]:grid-cols-[minmax(0,458px)_minmax(0,448px)] @[900px]:items-center @[900px]:justify-center @[900px]:gap-x-[clamp(40px,8vw,124px)] @[900px]:py-12">
        <div className="min-w-0">{pass}</div>
        <div className="min-w-0">{panel}</div>
      </div>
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
