import { Link2 } from "lucide-react";
import { useState } from "react";

import { PriceField, priceError, TransferWindowField } from "~/components/create/seat-and-price";
import { Button } from "~/components/ui/button";
import { LabeledSwitch } from "~/components/ui/switch";
import { useDemoMode } from "~/lib/auth";
import { defaultTransferWindowSeconds } from "~/shared/deal-status";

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
}: {
  price: string;
  priceFieldError: string | null;
  onPriceChange: (next: string) => void;
  onPriceBlur: () => void;
  isPublic: boolean;
  transferWindowSeconds: number;
  onPublicChange: (next: boolean) => void;
  onWindowChange: (seconds: number) => void;
  busy: boolean;
  ready: boolean;
}) {
  const demo = useDemoMode();
  const [windowTouched, setWindowTouched] = useState(false);

  return (
    <>
      <PriceField
        error={priceFieldError ?? priceError(price)}
        onBlur={onPriceBlur}
        onChange={onPriceChange}
        value={price}
      />
      <LabeledSwitch
        checked={isPublic}
        description={
          isPublic
            ? "Anyone browsing Open Swaps can find it."
            : "Only people with the link can see it."
        }
        label="Also list in Open Swaps"
        onCheckedChange={(next) => {
          onPublicChange(next);
          if (!windowTouched) onWindowChange(defaultTransferWindowSeconds(next));
        }}
      />
      <TransferWindowField
        demo={demo}
        isPublic={isPublic}
        onChange={(seconds) => {
          setWindowTouched(true);
          onWindowChange(seconds);
        }}
        value={transferWindowSeconds}
      />
      <Button
        icon={<Link2 aria-hidden className="size-5" />}
        busy={busy}
        className="w-full"
        disabled={!ready}
        type="submit"
      >
        Create swap link
      </Button>
    </>
  );
}
