import { defineTheme, type TokenName, type TokenValue } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

// Neutral names the family "Figtree"; the bundled font calls itself this.
const uiFamily =
  '"Figtree Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** Reader-specific tokens layered on neutral. Cast: Astryx TokenName is core-only. */
const readerTokens = {
  // Neutral ships a near-white placeholder accent; mdreadr owns the logo blue (#36A9E1).
  "--color-accent": ["#1c7ea8", "#5ebae7"],
  // Neutral's dark body text is pure #fff; the paper is warm, so tint it to
  // match (DESIGN §1: no pure black or white on either sheet).
  "--color-text-primary": ["#111111", "#f2ede6"],
  "--color-text-accent": ["#166b8f", "#7ecbef"],
  "--reader-well-bg": ["#faf8f5", "#1c1a18"],
  "--reader-paper-bg": ["#faf8f5", "#1c1a18"],
  "--reader-chrome-bg": ["rgb(250 248 245 / 0.92)", "rgb(28 26 24 / 0.92)"],
  // The chrome is translucent so the prose blurs under it; anything that
  // *covers* the chrome (the find bar) needs the same colour at full opacity,
  // or the controls it stands in for read through it.
  "--reader-chrome-bg-solid": ["rgb(250 248 245)", "rgb(28 26 24)"],
  "--font-family-body": uiFamily,
  "--font-family-heading": uiFamily,
  "--reader-prose-family":
    '"Source Serif 4 Variable", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
} satisfies Record<string, TokenValue>;

export const mdreadrTheme = defineTheme({
  name: "mdreadr",
  extends: neutralTheme,
  tokens: readerTokens as Partial<Record<TokenName, TokenValue>>,
});
