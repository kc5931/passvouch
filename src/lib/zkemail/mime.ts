import { parseMessage, parseTagList, toParsedHeaders } from "./dkim";
import { base64Decode, decodeQuotedPrintable, utf8Decode, utf8Encode } from "./encoding";
import type { ParsedHeaders } from "./types";

interface TextPart {
  type: "text/plain" | "text/html";
  text: string;
}

/** Returns readable body text, preferring `text/plain` and falling back to tag-stripped HTML. */
export function extractReadableText(headers: ParsedHeaders, body: string): string {
  const parts = collectTextParts(headers, body);
  const plain = parts.find((part) => part.type === "text/plain");
  if (plain) return plain.text;
  const html = parts.find((part) => part.type === "text/html");
  return html ? htmlToText(html.text) : "";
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

function htmlToText(html: string): string {
  return html
    .replaceAll(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replaceAll(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])\s*\/?>/gi, "\n")
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&#39;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll(/[ \t]+/g, " ")
    .replaceAll(/ *\n */g, "\n")
    .trim();
}
