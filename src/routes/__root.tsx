import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { NuqsAdapter } from "nuqs/adapters/tanstack-router";
import type { ReactNode } from "react";

import { BottomBar, TopBar } from "~/components/layout/top-bar";
import { THEME_INIT_SCRIPT, useThemePreference } from "~/lib/theme";
import type { RouterContext } from "~/router";

import appCss from "~/styles/app.css?url";

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "color-scheme", content: "light dark" },
      { title: "PassVouch | Safe fan-to-fan ticket swaps" },
      {
        name: "description",
        content:
          "Buy and sell Ticketmaster or AXS tickets directly with another fan while PassVouch holds the payment until you check your seat.",
      },
    ],
    links: [
      {
        rel: "preload",
        href: "/fonts/instrument-sans.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "stylesheet", href: appCss },
    ],
    scripts: [{ children: THEME_INIT_SCRIPT }],
  }),
  component: RootComponent,
});

function Shell() {
  useThemePreference();
  return (
    <>
      <a
        className="pv-focus rounded-pv-control bg-pv-ink text-pv-note text-pv-paper fixed start-4 top-4 z-[60] -translate-y-24 px-5 py-3 font-bold focus:translate-y-0"
        href="#main"
      >
        Skip to content
      </a>
      <TopBar />
      <main className="min-h-[60dvh]" id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <BottomBar />
    </>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <RootDocument>
      <QueryClientProvider client={queryClient}>
        <NuqsAdapter>
          <Shell />
        </NuqsAdapter>
      </QueryClientProvider>
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="font-[450] tracking-[-0.015em]">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
