const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8");

export function utf8Encode(value: string): Uint8Array<ArrayBuffer> {
  return textEncoder.encode(value);
}

export function utf8Decode(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function base64Decode(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replaceAll(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCodePoint(byte);
  return btoa(binary);
}

export function decodeQuotedPrintable(value: string): Uint8Array<ArrayBuffer> {
  const joined = value.replaceAll(/=[ \t]*\r?\n/g, "");
  const bytes: number[] = [];
  for (let index = 0; index < joined.length; index++) {
    const char = joined.charAt(index);
    const hex = joined.slice(index + 1, index + 3);
    if (char === "=" && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(Number.parseInt(hex, 16));
      index += 2;
      continue;
    }
    bytes.push(...utf8Encode(char));
  }
  return Uint8Array.from(bytes);
}

/** Encodes `value` as quoted-printable with soft line breaks under 76 columns, CRLF line endings. */
export function encodeQuotedPrintable(value: string): string {
  const lines = value.split(/\r?\n/);
  const encoded = lines.map(encodeQuotedPrintableLine);
  return encoded.join("\r\n");
}

function encodeQuotedPrintableLine(line: string): string {
  const tokens: string[] = [];
  for (const char of line) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "=" || code > 126 || (code < 32 && char !== "\t")) {
      tokens.push(
        ...[...utf8Encode(char)].map(
          (byte) => `=${byte.toString(16).toUpperCase().padStart(2, "0")}`,
        ),
      );
      continue;
    }
    tokens.push(char);
  }
  const chunks: string[] = [];
  let current = "";
  for (const token of tokens) {
    if (current.length + token.length > 75) {
      chunks.push(`${current}=`);
      current = "";
    }
    current += token;
  }
  chunks.push(current);
  return chunks.join("\r\n");
}

export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
