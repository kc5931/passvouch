import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { MobileHelpLinks } from "~/components/home/help";
import { Preview } from "~/components/home/listings";
import { buttonStyles } from "~/components/ui/button";
import { InlineError, Skeleton } from "~/components/ui/status";
import { isBrowser, publicDealsQuery } from "~/lib/queries";

const preview = publicDealsQuery({ limit: 3, provider: "all", sort: "newest" });

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "PassVouch | Swap concert tickets directly with fans" }] }),
  loader: ({ context }) => {
    if (isBrowser) void context.queryClient.prefetchQuery(preview);
  },
  component: HomePage,
});

function HomePage() {
  const listings = useQuery(preview);
  const items = listings.data?.items
    .filter((deal) => deal.isPublic && deal.status === "open")
    .slice(0, 3);
  return (
    <div className="relative isolate">
      {listings.isPending || items?.[1] ? (
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 -z-10 hidden h-[270px] bg-(--wallet-backdrop) md:block"
        />
      ) : null}
      <div className="pb-safe-or-9 mx-auto w-full max-w-[1120px] px-[18px] md:px-6">
        {items ? (
          <Preview items={items} />
        ) : listings.isError ? (
          <div className="flex max-w-xl flex-col gap-5 py-8">
            <h1 className="text-[31px] font-bold tracking-tight md:text-[44px]">Find tickets</h1>
            <InlineError
              message="We couldn’t load the latest tickets."
              onRetry={() => void listings.refetch()}
            />
            <Link className={buttonStyles("secondary")} to="/browse">
              Browse all tickets
            </Link>
          </div>
        ) : (
          <div
            aria-busy="true"

            className="flex flex-col gap-5 pt-4 md:gap-8 md:pt-10"
          >
            <output className="sr-only">Loading tickets</output>
            <Skeleton className="h-16 w-48" />
            <div className="grid gap-3 md:grid-cols-2 md:gap-[22px]">
              <Skeleton className="h-[157px] rounded-[22px] md:h-[244px]" />
              <Skeleton className="h-[157px] rounded-[22px] md:h-[244px]" />
            </div>
          </div>
        )}
        <MobileHelpLinks />
      </div>
    </div>
  );
}
