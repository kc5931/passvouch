import { createCn } from "cn/config";

/**
 * Registers the design system's custom theme utilities so `text-pv-note` never conflicts with a
 * color.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "pv-micro",
            "pv-small",
            "pv-note",
            "pv-body",
            "pv-lead",
            "pv-subtitle",
            "pv-title",
            "pv-headline",
            "pv-hero",
          ],
        },
      ],
      "font-family": [{ font: ["pv-sans", "pv-serif", "pv-mono"] }],
      rounded: [{ rounded: ["pv-control", "pv-pass", "pv-round"] }],
      ease: [{ ease: ["pv-out"] }],
    },
  },
});
