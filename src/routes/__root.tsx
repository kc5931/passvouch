import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { NuqsAdapter } from "nuqs/adapters/tanstack-router";
import type { ReactNode } from "react";
import { Toaster } from "sileo";

import { DemoBar } from "~/components/layout/demo-bar";
import { Footer } from "~/components/layout/footer";
import { TopBar } from "~/components/layout/top-bar";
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
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..800;1,9..40,400..700&family=Fraunces:ital,opsz,wght@0,9..144,500..700;1,9..144,500..700&family=IBM+Plex+Mono:wght@400;500;600&display=swap",
      },
      { rel: "stylesheet", href: appCss },
    ],
    scripts: [{ children: THEME_INIT_SCRIPT }],
  }),
  component: RootComponent,
});

function Shell() {
  const theme = useThemePreference();
  return (
    <>
      <a
        className="pv-focus rounded-pv-control bg-pv-ink text-pv-note text-pv-paper fixed start-4 top-4 z-[60] -translate-y-24 px-5 py-3 font-bold focus:translate-y-0"
        href="#main"
      >
        Skip to content
      </a>
      <DemoBar />
      <TopBar />
      <main className="min-h-[60dvh]" id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <Footer />
      <Toaster position="top-center" theme={theme} />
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
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
