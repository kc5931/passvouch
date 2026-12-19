import type { QueryClient } from "@tanstack/react-query";
import { createRouter, Link } from "@tanstack/react-router";

import { EmptyNotice, Page } from "~/components/layout/page";
import { buttonStyles } from "~/components/ui/button";
import { createQueryClient, isBrowser, persistPublicQueries } from "~/lib/queries";

import { routeTree } from "./routeTree.gen";

export interface RouterContext {
  queryClient: QueryClient;
}

function NotFound() {
  return (
    <Page width="narrow">
      <EmptyNotice
        action={
          <Link className={buttonStyles("primary")} to="/browse">
            Browse tickets
          </Link>
        }
        body="That page doesn't exist or has moved."
        title="Page not found"
      />
    </Page>
  );
}

function RouteError() {
  return (
    <Page width="narrow">
      <EmptyNotice
        action={
          <Link className={buttonStyles("primary")} to="/">
            Back to home
          </Link>
        }
        body="Something went wrong loading this page. Try again in a moment."
        title="This page couldn’t load"
      />
    </Page>
  );
}

export function getRouter() {
  const queryClient = createQueryClient();
  if (isBrowser) persistPublicQueries(queryClient);
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: RouteError,
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
