import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import {
  Hero,
  HowItWorks,
  OpenSwapsPreview,
  PriceComparison,
  TrustQuestions,
} from "~/components/home/sections";
import { useDemoMode } from "~/lib/auth";
import { isBrowser, publicDealsQuery } from "~/lib/queries";

const PREVIEW = { limit: 3 } as const;

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "PassVouch | Swap concert tickets directly with fans" }] }),
  loader: ({ context }) => {
    if (isBrowser)
      void context.queryClient.prefetchQuery(
        publicDealsQuery({ ...PREVIEW, provider: "all", sort: "newest" }),
      );
  },
  component: HomePage,
});

function HomePage() {
  const demo = useDemoMode();
  const listings = useQuery(publicDealsQuery({ ...PREVIEW, provider: "all", sort: "newest" }));
  return (
    <>
      <Hero />
      <HowItWorks />
      <PriceComparison />
      <OpenSwapsPreview
        failed={listings.isError && !listings.data}
        items={listings.data?.items}
        loading={listings.isPending}
        onRetry={() => void listings.refetch()}
      />
      <TrustQuestions demo={demo} />
    </>
  );
}
