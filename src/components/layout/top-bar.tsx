import { Link, useRouterState } from "@tanstack/react-router";
import { Plus, Search, Tickets, UserRound } from "lucide-react";

import { HomeHelpLinks } from "~/components/home/help";
import { LogoMark } from "~/components/ui/icons";
import { safeNext, useMe, useDemoAccess } from "~/lib/auth";

const tabs = [
  { to: "/swaps", label: "My swaps", Icon: Tickets },
  { to: "/browse", label: "Browse", Icon: Search },
  { to: "/create", label: "Sell", Icon: Plus },
  { to: "/account", label: "Account", Icon: UserRound },
] as const;

export function BottomBar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data } = useMe();
  if (!(path === "/" && data?.user) && !tabs.some((tab) => tab.to === path)) return null;
  return (
    <div className="pb-safe md:hidden">
      <div aria-hidden className="h-[69px]" />
      <nav
        aria-label="Main"
        className="pb-safe bg-pv-paper border-pv-line fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t md:hidden"
      >
        {tabs.map(({ to, label, Icon }) => (
          <Link
            key={to}
            to={to}
            className="pv-focus pv-press text-pv-muted aria-[current=page]:text-pv-ink flex h-[68px] flex-col items-center justify-center gap-1 text-xs font-semibold aria-[current=page]:font-bold"
          >
            <Icon className="size-[21px]" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function TopBar() {
  const { data } = useMe();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.searchStr });
  const next = useRouterState({ select: (s) => safeNext(s.location.search.next) });
  const ticket = next.startsWith("/t/") ? next.split("?")[0] : undefined;
  const demo = useDemoAccess();
  const home = path === "/" && !data?.user;
  const auth = path === "/sign-in";
  return (
    <header className="pt-safe md:bg-(--wallet-backdrop) md:text-(--wallet-nav)">
      <div className="mx-auto flex h-[68px] w-full max-w-[1120px] items-center justify-between gap-3 px-[18px] md:h-20 md:px-6">
        <Link
          to="/"
          aria-label="PassVouch home"
          className="pv-focus pv-hit inline-flex items-center gap-1.5 text-[21px] font-[780] tracking-[-0.065em] md:text-[24px]"
        >
          <LogoMark className="h-[29px] w-[33px] md:w-9 md:text-(--wallet-sale)" />
          PassVouch
          {demo ? (
            <span className="bg-pv-recess text-pv-ink rounded-md px-1.5 py-1 text-xs font-semibold tracking-normal md:bg-(--wallet-headerbutton) md:text-white">
              Demo
            </span>
          ) : null}
        </Link>
        <nav
          aria-label="Header"
          className="flex items-center gap-6 text-[15px] font-semibold tracking-[-0.02em] md:gap-7 md:text-base"
        >
          {auth ? (
            ticket ? (
              <a className="pv-focus pv-hit" href={ticket}>
                Back to ticket
              </a>
            ) : (
              <Link className="pv-focus pv-hit" to="/browse">
                Browse tickets
              </Link>
            )
          ) : (
            <>
              {home ? (
                <HomeHelpLinks />
              ) : (
                <div className="hidden items-center gap-7 md:flex">
                  {tabs.slice(0, 2).map(({ to, label }) => (
                    <Link
                      className="pv-focus pv-hit text-(--wallet-subdued) hover:text-white aria-[current=page]:font-bold aria-[current=page]:text-white"
                      key={to}
                      to={to}
                    >
                      {label}
                    </Link>
                  ))}
                </div>
              )}
              <Link
                className="pv-focus pv-press hidden h-11 items-center gap-2 rounded-xl bg-(--wallet-sale) px-4 font-bold text-[#181636] hover:brightness-95 md:inline-flex"
                to="/create"
              >
                <Plus aria-hidden className="size-5" />
                Sell a ticket
              </Link>
              {data?.user ? (
                path !== "/account" && (
                  <Link
                    aria-label="Account"
                    className="pv-focus pv-hit pv-press bg-pv-recess grid size-9 place-items-center rounded-[10px] md:size-11 md:bg-(--wallet-headerbutton)"
                    to="/account"
                  >
                    <UserRound aria-hidden className="size-5" />
                  </Link>
                )
              ) : (
                <Link
                  className="pv-focus pv-hit font-bold"
                  search={path === "/" ? {} : { next: path + search }}
                  to="/sign-in"
                >
                  Sign in
                </Link>
              )}
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
