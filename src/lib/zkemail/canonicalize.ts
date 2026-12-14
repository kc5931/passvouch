import type { ParsedHeaders } from "./types";

export interface RawHeader {
  /** Header name exactly as written. */
  name: string;
  /** Everything after the first colon, folding preserved, no trailing CRLF. */
  value: string;
}

export interface ParsedMessage {
  headers: RawHeader[];
  body: string;
}

/** Splits an RFC 5322 message into raw headers and body, normalising bare LF to CRLF. */
export function parseMessage(raw: string): ParsedMessage {
  const normalized = raw.replaceAll(/\r?\n/g, "\r\n");
  const separator = normalized.indexOf("\r\n\r\n");
  const headerBlock = separator === -1 ? normalized : normalized.slice(0, separator);
  const body = separator === -1 ? "" : normalized.slice(separator + 4);
  const headers: RawHeader[] = [];
  for (const line of headerBlock.split("\r\n")) {
    if (/^[ \t]/.test(line)) {
      const last = headers.at(-1);
      if (last) last.value += `\r\n${line}`;
      continue;
    }
    const colon = line.indexOf(":");
    if (colon > 0) headers.push({ name: line.slice(0, colon), value: line.slice(colon + 1) });
  }
  return { headers, body };
}

export function unfold(value: string): string {
  return value.replaceAll(/\r\n(?=[ \t])/g, "").trim();
}

export function toParsedHeaders(headers: readonly RawHeader[]): ParsedHeaders {
  const all = new Map<string, string[]>();
  for (const header of headers) {
    const key = header.name.trim().toLowerCase();
    const values = all.get(key) ?? [];
    values.push(unfold(header.value));
    all.set(key, values);
  }
  return { all, first: (name) => all.get(name.toLowerCase())?.[0] };
}

export function canonicalizeHeader(header: RawHeader, mode: "relaxed" | "simple"): string {
  if (mode === "simple") return `${header.name}:${header.value}\r\n`;
  const value = unfold(header.value)
    .replaceAll(/[ \t]+/g, " ")
    .trim();
  return `${header.name.trim().toLowerCase()}:${value}\r\n`;
}

export function canonicalizeBody(body: string, mode: "relaxed" | "simple"): string {
  const lines = body.split("\r\n");
  const processed =
    mode === "simple"
      ? lines
      : lines.map((line) => line.replaceAll(/[ \t]+/g, " ").replace(/ $/, ""));
  while (processed.length > 0 && processed.at(-1) === "") processed.pop();
  if (processed.length === 0) return mode === "simple" ? "\r\n" : "";
  return `${processed.join("\r\n")}\r\n`;
}

export function parseTagList(value: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const part of value.split(";")) {
    const equals = part.indexOf("=");
    if (equals === -1) continue;
    const name = part.slice(0, equals).trim();
    if (name !== "" && !tags.has(name))
      tags.set(
        name,
        part
          .slice(equals + 1)
          .replaceAll(/\s+/g, " ")
          .trim(),
      );
  }
  return tags;
}
