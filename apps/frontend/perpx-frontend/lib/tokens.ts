/**
 * Design tokens for code that cannot read CSS variables (the chart canvas).
 * Must match the @theme block in app/globals.css; test/tokens.test.ts checks
 * both against DESIGN.md.
 */
export const TOKENS = {
  bg: "#0e1116",
  surface: "#151a21",
  line: "#20262e",
  "control-line": "#566170",
  text: "#eef1f5",
  muted: "#98a2b0",
  long: "#45b88d",
  "long-fill": "#1a7f5a",
  short: "#f0757e",
  "short-fill": "#c7404c",
  liquidation: "#e3b04b",
  accent: "#7fa8f5",
} as const;

export type TokenName = keyof typeof TOKENS;
