import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { BANNED_COPY_PATTERN, violatesCopyRule } from "./copy-rule";
import { API_ERROR_CODES, ERROR_TABLE } from "./schemas";

const SOURCE_ROOTS = ["../server", "../orpc"].map((path) => join(import.meta.dirname, path));
const SRC = join(import.meta.dirname, "..");
const UI_ROOTS = [join(SRC, "routes"), join(SRC, "components")];
const UI_COPY_FILES = ["deal-copy", "errors", "format", "money"].map((name) =>
  join(SRC, "lib", `${name}.ts`),
);
const EXTRA_BANNED = /\b(Base|ETH|Ethereum|USDC|zkEmail|DKIM|escrow|crypto|wallet|gas|token)\b/;

function sourceFiles(directory: string, extensions = [".ts"]): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return name === "api" ? [] : sourceFiles(path, extensions);
    const matches = extensions.some((extension) => name.endsWith(extension));
    return matches &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".gen.ts") &&
      name !== "test-harness.ts"
      ? [path]
      : [];
  });
}

function uiFiles(): string[] {
  return [...UI_ROOTS.flatMap((root) => sourceFiles(root, [".ts", ".tsx"])), ...UI_COPY_FILES];
}

/** Visible text: JSX text nodes and string literals outside imports and class lists. */
function visibleStrings(source: string): string[] {
  const jsxText = [...source.matchAll(/>([^<>{}=;]*[A-Za-z][^<>{}=;]*)</g)].map(
    ([, text]) => text ?? "",
  );
  const literals = source
    .split("\n")
    .filter(
      (line) => !/^\s*(import|export \* from)\b|\bclassName=|\bcn\(|\bsrc=|\bhref=/.test(line),
    )
    .flatMap((line) =>
      [...line.matchAll(/"([^"\\]*(?:\\.[^"\\]*)*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? ""),
    );
  return [...jsxText, ...literals]
    .map((text) => text.replaceAll(/\(--[a-z][a-z0-9-]*\)/g, "").trim())
    .filter((text) => /\s|^[A-Z]/.test(text));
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

  it("ignores Tailwind custom properties without hiding prose", () => {
    const strings = visibleStrings(
      'const style = "text-(--wallet-nav) font-bold";\nconst copy = "Use your wallet";',
    );
    expect(strings.filter(violatesCopyRule)).toEqual(["Use your wallet"]);
  });

  it("keeps all UI copy free of banned jargon", () => {
    const files = uiFiles();
    expect(files.length).toBeGreaterThan(20);
    const offenders = files.flatMap((file) =>
      visibleStrings(readFileSync(file, "utf8"))
        .filter((text) => BANNED_COPY_PATTERN.test(text) || EXTRA_BANNED.test(text))
        .map((text) => `${file.slice(SRC.length)}: ${text}`),
    );
    expect(offenders).toEqual([]);
  });

  it("uses no em dashes or middle dots in UI files", () => {
    const offenders = uiFiles().filter((file) => /[\u2014\u00b7]/.test(readFileSync(file, "utf8")));
    expect(offenders.map((file) => file.slice(SRC.length))).toEqual([]);
  });
});
