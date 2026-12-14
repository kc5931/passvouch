import { createFileRoute } from "@tanstack/react-router";

import { cn } from "~/lib/utils";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <main className={cn("p-safe flex min-h-dvh flex-col items-center justify-center gap-2")}>
      <h1 className="text-3xl font-semibold">PassVouch</h1>
      <p className="text-neutral-500">Safe fan-to-fan ticket swaps.</p>
    </main>
  );
}
