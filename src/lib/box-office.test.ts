import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PriceComparison } from "~/components/home/sections";
import { Pass } from "~/components/ticket/pass";

import { artHash, printSpec, rosette } from "./art";
import { formatRemaining } from "./format";
import { countdownAt } from "./use-countdown";

describe("Box Office countdown", () => {
  it("displays explicit units and rounds a partial second up", () => {
    expect(formatRemaining(697_900)).toBe("11m 38s");
    expect(formatRemaining(4_320_000)).toBe("1h 12m");
    expect(formatRemaining(-1)).toBe("0m 00s");
  });
  it("uses the full transfer, inspection or review duration for the arc", () => {
    for (const duration of [7200, 14400, 900]) {
      const start = 1_000_000;
      const end = start + duration * 1000;
      expect(countdownAt(start, end, end - 698_000)?.fraction).toBeCloseTo(698 / duration, 8);
      expect(countdownAt(start, end, start - 1)?.fraction).toBe(1);
      expect(countdownAt(start, end, end + 1)?.fraction).toBe(0);
      expect(countdownAt(end, start, start)).toBeNull();
    }
  });
});
describe("Box Office ticket art", () => {
  it("selects the approved ink for each reference and draws 42 ellipses", () => {
    const examples = {
      Lorde: "blue",
      "PassVouch Demo Night": "blue",
      Mitski: "fir",
      "Omar Apollo": "rust",
      "Rina Sawayama": "violet",
      SZA: "rose",
    };
    for (const [event, ink] of Object.entries(examples)) {
      const spec = printSpec(event, "2027-06-19", null);
      expect(spec.ink).toBe(ink);
      expect(rosette(spec.ink)).toHaveLength(42);
    }
    expect(rosette("blue")[0]).toEqual({ rx: 136, ry: 39, rotate: 0 });
  });
  it("normalizes whitespace and case and selects an ink by the event hash", () => {
    const name = "  Local  Show ";
    const date = "2027-06-19";
    const hash = artHash("local show", date, "venue");
    expect(artHash(name, date, "VENUE")).toBe(hash);
    expect(printSpec(name, date, "VENUE").ink).toBe(
      ["blue", "fir", "rust", "violet", "rose"][hash % 5],
    );
  });
});

describe("Box Office rendered copy", () => {
  it("shows buyer and seller totals separately from the hypothetical comparison", () => {
    const html = renderToStaticMarkup(createElement(PriceComparison));
    const copy = html.replaceAll(/<[^>]+>/g, " ");
    expect(copy).toMatch(/Buyer fee\s+\$0\s+Buyer pays\s+\$320\s/);
    expect(copy).toMatch(/Seller fee \(1%\)\s+\$3\.20\s+Seller gets\s+\$316\.80/);
    expect(copy).toMatch(/hypothetical 30% buyer fee.*\$416/);
    expect(copy).toMatch(/Buyer would save\s+\$96\s+Combined fee difference\s+\$92\.80/);
  });
  it("identifies a demo receipt without implying a provider endorsement or repeating the quantity", () => {
    const html = renderToStaticMarkup(
      createElement(Pass, {
        ticket: {
          provider: "demo",
          eventName: "PassVouch Demo Night",
          eventDate: "2027-06-19",
          venue: null,
          section: "112",
          row: "14",
          seat: "7",
        },
      }),
    );
    expect(html).toContain("Demo ticket");
    expect(html).toContain("1 SEAT");
    expect(html).not.toContain("1 ticket");
    expect(html).not.toContain("Clairo");
    expect(html.match(/<ellipse /g)).toHaveLength(42);
  });
});
