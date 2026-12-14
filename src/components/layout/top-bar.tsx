import { Link, useRouterState } from "@tanstack/react-router";
import { Menu as MenuIcon } from "lucide-react";
import { useState } from "react";

import { buttonStyles } from "~/components/ui/button";
import { Modal } from "~/components/ui/dialog";
import { LogoMark } from "~/components/ui/icons";
import { useMe } from "~/lib/auth";
import { cn } from "~/lib/utils";

const LINK =
  "pv-focus pv-hit relative inline-flex min-h-11 items-center px-1 text-pv-note font-semibold tracking-[-0.015em] text-pv-ink hover:text-pv-action aria-[current=page]:text-pv-action aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8";

function NavLinks({ itemClassName, onSelect }: { itemClassName?: string; onSelect?: () => void }) {
  return (
    <>
      <Link className={cn(LINK, itemClassName)} onClick={onSelect} to="/browse">
        Open Swaps
      </Link>
      <Link className={cn(LINK, itemClassName)} onClick={onSelect} to="/create">
        Sell a ticket
      </Link>
      <Link className={cn(LINK, itemClassName)} onClick={onSelect} to="/swaps">
        My Swaps
      </Link>
    </>
  );
}

function MobileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        aria-label="Menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="pv-focus pv-press rounded-pv-control hover:bg-pv-ink/5 inline-flex size-11 items-center justify-center md:hidden"
        onClick={() => setOpen(true)}
        type="button"
      >
        <MenuIcon aria-hidden className="size-6" />
      </button>
      <Modal title="Menu" open={open} onOpenChange={setOpen}>
        <nav aria-label="Main" className="flex flex-col gap-1">
          <NavLinks itemClassName="text-pv-body" onSelect={() => setOpen(false)} />
        </nav>
      </Modal>
    </>
  );
}

function AccountCapsule() {
  const { data } = useMe();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useRouterState({ select: (state) => state.location.searchStr });
  if (pathname === "/sign-in") return null;
  if (data?.user)
    return (
      <Link
        className={buttonStyles(
          "capsule",
          cn(
            "max-sm:px-3",
            pathname === "/account" && "ring-pv-action ring-offset-pv-paper ring-2 ring-offset-2",
          ),
        )}
        to="/account"
      >
        Account
      </Link>
    );
  return (
    <Link
      className={buttonStyles("capsule", "max-sm:px-3")}
      search={{ next: `${pathname}${search}` }}
      to="/sign-in"
    >
      Sign in
    </Link>
  );
}

export function TopBar() {
  return (
    <header className="pt-safe border-pv-line border-b">
      <div className="mx-auto flex h-[66px] w-full max-w-[1208px] items-center justify-between gap-3 px-5 md:h-[80px] md:px-6">
        <Link
          aria-label="PassVouch home"
          className="pv-focus pv-hit rounded-pv-control inline-flex items-center gap-[9px] text-[22px] font-extrabold tracking-[-0.05em] md:text-[24px]"
          to="/"
        >
          <LogoMark className="size-[26px] md:size-7" />
          PassVouch
        </Link>
        <div className="flex items-center gap-1 md:ms-10 md:flex-1 md:gap-8">
          <nav aria-label="Main" className="hidden items-center gap-6 md:me-auto md:flex">
            <NavLinks />
          </nav>
          <AccountCapsule />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
