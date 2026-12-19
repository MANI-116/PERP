import { describe, expect, it } from "bun:test";

import { TOKENS } from "@/lib/tokens";

/**
 * The design spec is the source of truth for colour tokens. This test fails
 * if globals.css drifts from the token table in DESIGN.md.
 */
const root = new URL("..", import.meta.url);
const spec = await Bun.file(new URL("design/perpx-design/DESIGN.md", root)).text();
const css = await Bun.file(new URL("app/globals.css", root)).text();

function specTokens(): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of spec.matchAll(/^\|\s*([a-z-]+)\s*\|\s*(#[0-9A-Fa-f]{6})\s*\|/gm)) {
    tokens[match[1]] = match[2].toLowerCase();
  }
  return tokens;
}

function cssValue(token: string): string | undefined {
  const match = css.match(new RegExp(`--color-${token}:\\s*(#[0-9a-fA-F]{6})`));
  return match?.[1].toLowerCase();
}

describe("design tokens", () => {
  const tokens = specTokens();

  it("should read all twelve colour tokens from the spec", () => {
    expect(Object.keys(tokens).length).toBe(12);
  });

  for (const [token, hex] of Object.entries(tokens)) {
    it(`should define --color-${token} as ${hex} when the spec says so`, () => {
      expect(cssValue(token)).toBe(hex);
    });
  }

  for (const [token, hex] of Object.entries(tokens)) {
    it(`should give the canvas the same ${token} as the spec`, () => {
      expect<string>(TOKENS[token as keyof typeof TOKENS]).toBe(hex);
    });
  }
});
