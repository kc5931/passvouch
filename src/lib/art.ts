const INKS = ["blue", "fir", "rust", "violet", "rose"] as const;
export type PrintInk = (typeof INKS)[number];

/** Curated sample art direction, by normalized artist name. Every other event uses the hash. */
const CURATED: readonly { prefix: string; ink: PrintInk; short: string }[] = [
  { prefix: "passvouch demo night", ink: "blue", short: "Demo Night" },
  { prefix: "demo night", ink: "blue", short: "Demo Night" },
  { prefix: "mitski", ink: "fir", short: "Mitski" },
  { prefix: "lorde", ink: "blue", short: "Lorde" },
  { prefix: "sza", ink: "rose", short: "SZA" },
  { prefix: "omar apollo", ink: "rust", short: "Omar Apollo" },
  { prefix: "rina sawayama", ink: "violet", short: "Rina" },
];

export function normalizeEventName(name: string): string {
  return name.normalize("NFKC").trim().replaceAll(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export function normalizeVenue(venue: string | null): string {
  return venue === null ? "" : normalizeEventName(venue);
}

/** FNV-1a over UTF-8 bytes. Never includes a person, deal, price or seat. */
export function artHash(eventName: string, isoDate: string, venue: string | null): number {
  const key = [normalizeEventName(eventName), isoDate, normalizeVenue(venue)].join("\u001f");
  let hash = 2_166_136_261;
  for (const byte of new TextEncoder().encode(key)) hash = Math.imul(hash ^ byte, 16_777_619) >>> 0;
  return hash;
}

function curatedFor(eventName: string) {
  const name = normalizeEventName(eventName);
  return CURATED.find(
    ({ prefix }) =>
      name === prefix || name.startsWith(`${prefix}:`) || name.startsWith(`${prefix} `),
  );
}

export interface PrintSpec {
  ink: PrintInk;
  title: string;
  titleSize: number;
}

function graphemes(text: string): string[] {
  return [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].map(
    ({ segment }) => segment,
  );
}

const TITLE_WIDTH_LIMIT = 44;
const TITLE_EM_WIDTH = 0.46;

/** Starts at 16cqw, drops to 8cqw, then falls back to at most three initials. */
export function fitPrintTitle(name: string): { title: string; titleSize: number } {
  const length = graphemes(name).length;
  for (const size of [16, 8])
    if (length * TITLE_EM_WIDTH * size <= TITLE_WIDTH_LIMIT)
      return { title: name, titleSize: size };
  const initials = name
    .split(/[\s:,-]+/)
    .filter(Boolean)
    .map((word) => graphemes(word)[0] ?? "")
    .slice(0, 3)
    .join("");
  return { title: initials || (graphemes(name)[0] ?? ""), titleSize: 16 };
}

export function printSpec(eventName: string, isoDate: string, venue: string | null): PrintSpec {
  const hash = artHash(eventName, isoDate, venue);
  const curated = curatedFor(eventName);
  const shortName = curated?.short ?? (eventName.split(":")[0]?.trim() || eventName);
  return {
    ink: curated?.ink ?? INKS[hash % INKS.length]!,
    ...fitPrintTitle(shortName),
  };
}

export const CLAIRO_PHOTO = "/images/clairo-duotone.jpg";

export const PHOTO_CREDIT = {
  label: "Justin Higuchi",
  href: "https://commons.wikimedia.org/wiki/File:Clairo_@_The_Greek_L.A._04_02_2022_%2852297749133%29.jpg",
  licenseLabel: "CC BY 2.0",
  licenseHref: "https://creativecommons.org/licenses/by/2.0/",
};

export function rosette(ink: PrintInk) {
  return Array.from({ length: 42 }, (_, index) => ({
    rx: ink === "violet" ? 94 : 136 - 1.8 * index,
    ry: ink === "blue" ? 39 + 0.25 * index : { fir: 66, rust: 25, violet: 27, rose: 116 }[ink],
    rotate: 3.6 * index,
  }));
}
