import { Link2 } from "lucide-react";
import { useState } from "react";

import { PriceField, priceError } from "~/components/create/seat-and-price";
import { Button } from "~/components/ui/button";
import { PillGroup } from "~/components/ui/pills";
import { LabeledSwitch } from "~/components/ui/switch";
import { useDemoMode } from "~/lib/auth";
import {
  DEMO_TRANSFER_WINDOW_SECONDS,
  defaultTransferWindowSeconds,
  TRANSFER_WINDOW_PRESETS,
} from "~/shared/deal-status";

interface ListingProps {
  price: string;
  priceFieldError: string | null;
  onPriceChange: (next: string) => void;
  onPriceBlur: () => void;
  isPublic: boolean;
  transferWindowSeconds: number;
  onPublicChange: (next: boolean) => void;
  onWindowChange: (seconds: number) => void;
  busy: boolean;
  demo: boolean;
  ready: boolean;
}

export function ListingFields({
  price,
  priceFieldError,
  onPriceChange,
  onPriceBlur,
  isPublic,
  transferWindowSeconds,
  onPublicChange,
  onWindowChange,
  busy,
  ready,
  demo,
}: ListingProps) {
  const allowDemoTime = useDemoMode();
  const [windowTouched, setWindowTouched] = useState(false);
  const options = [
    ...(allowDemoTime
      ? [
          {
            value: String(DEMO_TRANSFER_WINDOW_SECONDS),
            label: "2 min",
            description: "2 minutes for a demo",
          },
        ]
      : []),
    ...TRANSFER_WINDOW_PRESETS.map((seconds) => ({
      value: String(seconds),
      label: `${seconds / 3600} hr`,
    })),
  ];
  return (
    <>
      <PriceField
        busy={busy}
        error={priceFieldError ?? priceError(price)}
        onBlur={onPriceBlur}
        onChange={onPriceChange}
        value={price}
      />
      <LabeledSwitch
        disabled={busy}
        checked={isPublic}
        description={
          isPublic ? "Anyone can find this seat." : "Only people with the link can see it."
        }
        label="List publicly in Browse"
        onCheckedChange={(next) => {
          onPublicChange(next);
          if (!windowTouched) onWindowChange(defaultTransferWindowSeconds(next));
        }}
      />
      <div className="flex flex-col gap-2">
        <p className="leading-[1.25] font-semibold tracking-[-0.015em] md:text-[17px]">
          Time to send after payment<span className="md:hidden"> (runs overnight)</span>
        </p>
        <PillGroup
          variant="segmented"
          fill
          label="Time to send after payment"
          onValueChange={(next) => {
            if (busy) return;
            setWindowTouched(true);
            onWindowChange(Number(next));
          }}
          options={options}
          value={String(transferWindowSeconds)}
        />
        {transferWindowSeconds === DEMO_TRANSFER_WINDOW_SECONDS ? (
          <p className="text-pv-muted hidden md:block md:text-[15px]">
            The two-minute window is for demo swaps only.
          </p>
        ) : (
          <p className="text-pv-muted hidden md:block md:text-[15px]">
            The timer runs overnight. Choose a longer window if you’ll be away.
          </p>
        )}
      </div>
      <Button
        busy={busy}
        className="w-full gap-2.5 px-3 py-2"
        disabled={!ready || busy}
        type="submit"
      >
        {busy
          ? "Creating your link…"
          : isPublic
            ? "List publicly and create link"
            : demo
              ? "Create demo link"
              : "Create swap link"}
        {!busy ? <Link2 aria-hidden className="size-[18px] shrink-0" /> : null}
      </Button>
    </>
  );
}
