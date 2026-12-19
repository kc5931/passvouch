import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { SignInArt } from "~/components/layout/persona-choices";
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
    <Page className="max-w-[440px] pt-14 text-center md:pt-24">
      <SignInArt />
      <h1 className="mt-7 text-[32px] font-bold tracking-[-0.055em]">
        {pathname === "/swaps" ? "My swaps" : pathname === "/account" ? "Account" : "Sell a ticket"}
      </h1>
      <p className="text-pv-muted mx-auto my-5 max-w-[32ch]">{reason}</p>
      <Link
        className={buttonStyles("primary", "w-full")}
        search={{ next: pathname + search }}
        to="/sign-in"
      >
        Sign in
      </Link>
    </Page>
  );
}
