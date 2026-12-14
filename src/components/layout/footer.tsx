import { Link, useRouterState } from "@tanstack/react-router";

import { PHOTO_CREDIT } from "~/lib/art";
import { useMe } from "~/lib/auth";

const LINK =
  "pv-focus pv-hit relative inline-flex min-h-11 items-center text-pv-note font-semibold hover:text-pv-action";

export function Footer() {
  const showClairoCredit = useRouterState({ select: (state) => state.location.pathname === "/" });
  const signedIn = Boolean(useMe().data?.user);
  return (
    <footer className="border-pv-line pb-safe-or-10 mx-auto mt-[46px] w-full max-w-[1208px] border-t px-5 pt-10 md:mt-[74px] md:px-6">
      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="flex max-w-[56ch] flex-col gap-2">
          <p className="text-pv-body font-extrabold tracking-[-0.03em]">PassVouch</p>
          <p className="text-pv-small text-pv-muted">
            Independent of Ticketmaster, AXS, StubHub and SeatGeek.
          </p>
          {showClairoCredit ? (
            <p className="text-pv-small text-pv-muted">
              Clairo photo by{" "}
              <a
                className="pv-focus underline underline-offset-2"
                href={PHOTO_CREDIT.href}
                rel="noreferrer"
                target="_blank"
              >
                {PHOTO_CREDIT.label}
              </a>
              ,{" "}
              <a
                className="pv-focus underline underline-offset-2"
                href={PHOTO_CREDIT.licenseHref}
                rel="noreferrer"
                target="_blank"
              >
                {PHOTO_CREDIT.licenseLabel}
              </a>
              . Duotone by PassVouch.
            </p>
          ) : null}
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6">
          <Link className={LINK} to="/browse">
            Open Swaps
          </Link>
          <Link className={LINK} to="/swaps">
            My Swaps
          </Link>
          {signedIn ? (
            <Link className={LINK} to="/account">
              Account
            </Link>
          ) : (
            <Link className={LINK} to="/sign-in">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </footer>
  );
}
