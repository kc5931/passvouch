import { Menu } from "@base-ui/react/menu";
import { Link, useRouterState } from "@tanstack/react-router";
import { Menu as MenuIcon } from "lucide-react";

import { buttonStyles } from "~/components/ui/button";
import { LogoMark } from "~/components/ui/icons";
import { useMe } from "~/lib/auth";
import { cn } from "~/lib/utils";

const LINK =
  "pv-focus pv-hit relative inline-flex min-h-11 items-center rounded-pv-round px-1 text-pv-note font-semibold tracking-[-0.015em] text-pv-ink hover:text-pv-action aria-[current=page]:font-extrabold";

function NavLinks({ itemClassName }: { itemClassName?: string }) {
  return (
    <>
      <Link className={cn(LINK, itemClassName)} to="/browse">
        Open Swaps
      </Link>
      <Link className={cn(LINK, itemClassName)} to="/create">
        Sell a ticket
      </Link>
      <Link className={cn(LINK, itemClassName)} to="/swaps">
        My Swaps
      </Link>
    </>
  );
}

function MobileMenu() {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Menu"
        className="pv-focus pv-hit pv-press text-pv-ink hover:bg-pv-ink/5 inline-flex size-11 items-center justify-center rounded-full md:hidden"
      >
        <MenuIcon aria-hidden className="size-6" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" className="z-50" sideOffset={8}>
          <Menu.Popup className="border-pv-line bg-pv-white ease-pv-out min-w-[220px] origin-[var(--transform-origin)] rounded-[20px] border p-2 shadow-xl transition-[transform,opacity] duration-[120ms] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[starting-style]:duration-[180ms] motion-reduce:transition-none">
            <Menu.Item
              className="text-pv-body data-[highlighted]:bg-pv-peach flex min-h-12 items-center rounded-[12px] px-4 font-bold outline-none"
              render={<Link to="/browse" />}
            >
              Open Swaps
            </Menu.Item>
            <Menu.Item
              className="text-pv-body data-[highlighted]:bg-pv-peach flex min-h-12 items-center rounded-[12px] px-4 font-bold outline-none"
              render={<Link to="/create" />}
            >
              Sell a ticket
            </Menu.Item>
            <Menu.Item
              className="text-pv-body data-[highlighted]:bg-pv-peach flex min-h-12 items-center rounded-[12px] px-4 font-bold outline-none"
              render={<Link to="/swaps" />}
            >
              My Swaps
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function AccountCapsule() {
  const { data } = useMe();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useRouterState({ select: (state) => state.location.searchStr });
  if (pathname === "/sign-in")
    return (
      <Link className={buttonStyles("capsule")} to="/">
        Home
      </Link>
    );
  if (data?.user)
    return (
      <Link className={buttonStyles("capsule")} to="/account">
        Account
      </Link>
    );
  return (
    <Link
      className={buttonStyles("capsule")}
      search={{ next: `${pathname}${search}` }}
      to="/sign-in"
    >
      Sign in
    </Link>
  );
}

export function TopBar() {
  return (
    <header className="pt-safe">
      <div className="mx-auto flex h-[70px] w-full max-w-[1216px] items-center justify-between gap-3 px-5 md:h-[94px] md:px-6">
        <Link
          aria-label="PassVouch home"
          className="pv-focus pv-hit rounded-pv-round inline-flex items-center gap-[9px] text-[22px] font-extrabold tracking-[-0.05em] md:text-[24px]"
          to="/"
        >
          <LogoMark className="size-[26px] md:size-7" />
          PassVouch
        </Link>
        <div className="flex items-center gap-2 md:gap-8">
          <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            <NavLinks />
          </nav>
          <AccountCapsule />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
