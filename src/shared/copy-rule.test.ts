import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { BANNED_COPY_PATTERN, violatesCopyRule } from "./copy-rule";
import { API_ERROR_CODES, ERROR_TABLE } from "./schemas";

const SOURCE_ROOTS = ["../server", "../orpc"].map((path) => join(import.meta.dirname, path));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") && name !== "test-harness.ts"
      ? [path]
      : [];
  });
}

describe("copy rule (§6.4)", () => {
  it("flags the banned vocabulary", () => {
    for (const bad of [
      "Your wallet is empty",
      "Check the transaction hash",
      "escrow",
      "0xabc123",
      "Base Sepolia",
    ])
      expect(violatesCopyRule(bad)).toBe(true);
    for (const good of ["Add money to your balance first.", "Your payout is on its way."])
      expect(violatesCopyRule(good)).toBe(false);
  });

  it("keeps every API error message free of banned jargon", () => {
    expect(API_ERROR_CODES.length).toBeGreaterThanOrEqual(35);
    const offenders = API_ERROR_CODES.filter((code) =>
      BANNED_COPY_PATTERN.test(ERROR_TABLE[code].message),
    );
    expect(offenders).toEqual([]);
  });

  it("gives every error a status, a sentence, and no internal identifiers", () => {
    for (const code of API_ERROR_CODES) {
      const { status, message } = ERROR_TABLE[code];
      expect(status).toBeGreaterThanOrEqual(400);
      expect(message.endsWith(".")).toBe(true);
      expect(message).not.toMatch(/[A-Z]{2,}_[A-Z_]+|\bundefined\b|\bnull\b/);
    }
  });

  it("keeps hand-written user messages in server code free of banned jargon", () => {
    const messages: { file: string; text: string }[] = [];
    for (const root of SOURCE_ROOTS)
      for (const file of sourceFiles(root)) {
        const source = readFileSync(file, "utf8");
        for (const [, text] of source.matchAll(/\bmessage:\s*"([^"]+)"/g))
          if (text) messages.push({ file, text });
      }
    expect(messages.length).toBeGreaterThan(0);
    const offenders = messages
      .filter(({ text }) => BANNED_COPY_PATTERN.test(text))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });
});
