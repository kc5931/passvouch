export type PrintInk = "green" | "blue" | "red" | "plum";

const INKS: readonly PrintInk[] = ["green", "blue", "red", "plum"];

/** Curated sample art direction, by normalized artist name. Every other event uses the hash. */
const CURATED: readonly { prefix: string; ink: PrintInk; short: string }[] = [
  { prefix: "clairo", ink: "green", short: "Clairo" },
  { prefix: "mitski", ink: "green", short: "Mitski" },
  { prefix: "lorde", ink: "blue", short: "Lorde" },
  { prefix: "sza", ink: "blue", short: "SZA" },
  { prefix: "omar apollo", ink: "red", short: "Omar" },
  { prefix: "rina sawayama", ink: "plum", short: "Rina" },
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
  rotation: number;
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

/** Starts at 14cqw, drops to 8cqw, then falls back to at most three initials. */
export function fitPrintTitle(name: string): { title: string; titleSize: number } {
  const length = graphemes(name).length;
  for (const size of [14, 8])
    if (length * TITLE_EM_WIDTH * size <= TITLE_WIDTH_LIMIT)
      return { title: name, titleSize: size };
  const initials = name
    .split(/[\s:,-]+/)
    .filter(Boolean)
    .map((word) => graphemes(word)[0] ?? "")
    .slice(0, 3)
    .join("");
  return { title: initials || (graphemes(name)[0] ?? ""), titleSize: 14 };
}

export function printSpec(eventName: string, isoDate: string, venue: string | null): PrintSpec {
  const hash = artHash(eventName, isoDate, venue);
  const curated = curatedFor(eventName);
  const shortName = curated?.short ?? (eventName.split(":")[0]?.trim() || eventName);
  return {
    ink: curated?.ink ?? INKS[hash % 4] ?? "green",
    rotation: curated ? 0 : ((hash >>> 8) % 31) - 15,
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

export interface RosetteEllipse {
  rx: number;
  ry: number;
  rotate: number;
}

/** 29 nested ellipses, `i` from 0 through 28. */
export const ROSETTE: readonly RosetteEllipse[] = Array.from({ length: 29 }, (_, index) => ({
  rx: 113 - 1.85 * index,
  ry: 47 - 0.5 * index,
  rotate: 6.2 * index,
}));

export const SPARKLE_PATH = "M0 -20Q1 -1 20 0Q1 1 0 20Q-1 1 -20 0Q-1 -1 0 -20";

export const SPARKLES: readonly { x: number; y: number; scale: number }[] = [
  { x: 321, y: 109, scale: 1.7 },
  { x: 226, y: 31, scale: 0.55 },
  { x: 47, y: 143, scale: 0.48 },
  { x: 190, y: 163, scale: 0.38 },
];
