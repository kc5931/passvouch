import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { noteText, textAction } from "~/components/deal/tracker-layout";
import { Button } from "~/components/ui/button";
import { LiveStatus } from "~/components/ui/status";

export function CopyValue({
  value,
  email = false,
  preparing,
  compact,
}: {
  value: string;
  email?: boolean;
  preparing?: boolean;
  compact?: boolean;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timeout.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      clearTimeout(timeout.current);
      setStatus("copied");
      timeout.current = setTimeout(() => setStatus("idle"), 2000);
    } catch {
      clearTimeout(timeout.current);
      setStatus("failed");
    }
  }
  const copied = status === "copied";
  const label = email ? "email" : "link";
  const icon = copied ? (
    <Check aria-hidden className="size-4" />
  ) : (
    <Copy aria-hidden className="size-4" />
  );
  const feedback = (
    <>
      <LiveStatus>{copied ? (email ? "Email copied" : "Link copied") : ""}</LiveStatus>
      {status === "failed" ? (
        <p role="alert" className={noteText}>
          Couldn’t copy. Select the {label} above and copy it.
        </p>
      ) : null}
    </>
  );
  if (email)
    return (
      <>
        <div className="bg-pv-recess flex items-center gap-3 rounded-[14px] py-2 ps-3.5 pe-2">
          <p className="min-w-0 flex-1 font-[650] select-all" data-testid="transfer-recipient">
            {value}
          </p>
          <Button
            className="pv-hit min-h-9 shrink-0 gap-1.5 rounded-[9px] border-0 bg-(--app-panel) px-[11px] text-[14px] md:text-[14px]"
            aria-label="Copy buyer’s email"
            icon={icon}
            variant="secondary"
            onClick={() => void copy()}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        {feedback}
      </>
    );
  return (
    <>
      <p
        className="bg-pv-recess rounded-xl px-4 py-3.5 text-[15px] font-[550] select-all"
        data-testid="share-url"
      >
        {value}
      </p>
      <Button
        className={compact ? textAction : undefined}
        variant={compact ? "quiet" : "primary"}
        disabled={preparing}
        onClick={() => void copy()}
      >
        {copied ? "Copied" : "Copy swap link"}
        {icon}
      </Button>
      {feedback}
    </>
  );
}
