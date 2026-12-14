import { parseMessage, parseTagList, toParsedHeaders } from "./dkim";
import { base64Decode, decodeQuotedPrintable, utf8Decode, utf8Encode } from "./encoding";
import type { ParsedHeaders } from "./types";

interface TextPart {
  type: "text/plain" | "text/html";
  text: string;
}

export interface ReadableBody {
  /** Decoded body text, block elements as newlines. */
  text: string;
  /** Text of the first `<h1>`, when the chosen part is HTML. */
  heading: string | null;
}

/** Spec §5.1 step 5: prefer `text/html` (tags stripped to text), else `text/plain`. */
export function extractReadableBody(headers: ParsedHeaders, body: string): ReadableBody {
  const parts = collectTextParts(headers, body);
  const html = parts.find((part) => part.type === "text/html");
  if (html) {
    const text = htmlToText(html.text);
    const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html.text)?.[1];
    return { text, heading: heading ? htmlToText(heading).replaceAll("\n", " ").trim() : null };
  }
  const plain = parts.find((part) => part.type === "text/plain");
  return { text: plain?.text ?? "", heading: null };
}

function collectTextParts(headers: ParsedHeaders, body: string): TextPart[] {
  const contentType = headers.first("content-type") ?? "text/plain";
  const [mediaType = "text/plain", ...rest] = contentType.split(";");
  const type = mediaType.trim().toLowerCase();
  if (type.startsWith("multipart/")) {
    const boundary = parseTagList(rest.join(";")).get("boundary")?.replaceAll('"', "");
    if (!boundary) return [];
    return splitMultipart(body, boundary).flatMap((part) => {
      const parsed = parseMessage(part);
      return collectTextParts(toParsedHeaders(parsed.headers), parsed.body);
    });
  }
  if (type !== "text/plain" && type !== "text/html") return [];
  return [{ type, text: decodeTransfer(body, headers.first("content-transfer-encoding")) }];
}

function splitMultipart(body: string, boundary: string): string[] {
  const delimiter = `--${boundary}`;
  const sections = body.split(delimiter).slice(1);
  const parts: string[] = [];
  for (const section of sections) {
    if (section.startsWith("--")) break;
    parts.push(section.replace(/^\r\n/, "").replace(/\r\n$/, ""));
  }
  return parts;
}

function decodeTransfer(body: string, encoding: string | undefined): string {
  const normalized = encoding?.trim().toLowerCase();
  if (normalized === "quoted-printable") return utf8Decode(decodeQuotedPrintable(body));
  if (normalized === "base64") return utf8Decode(base64Decode(body));
  return utf8Decode(utf8Encode(body));
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  rsquo: "’",
  lsquo: "‘",
  bull: "•",
  middot: "·",
  ndash: "–",
  mdash: "\u2014",
};

function decodeEntities(text: string): string {
  return text.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code =
        name[1]?.toLowerCase() === "x"
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10_ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function htmlToText(html: string): string {
  const stripped = html
    .replaceAll(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replaceAll(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/table)\b[^>]*>/gi, "\n")
    .replaceAll(/<\/t[dh]\s*>/gi, " ")
    .replaceAll(/<[^>]+>/g, " ");
  return decodeEntities(stripped)
    .replaceAll("\u00A0", " ")
    .replaceAll(/[ \t]+/g, " ")
    .replaceAll(/ *\n */g, "\n")
    .replaceAll(/\n{2,}/g, "\n")
    .trim();
}
