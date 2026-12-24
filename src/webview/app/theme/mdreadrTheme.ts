import { defineTheme, type TokenName, type TokenValue } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

// The interface speaks in the voice of the system it runs on: San Francisco on
// a Mac, the desktop's own face on Linux. Only the Document has a face of its own.
const uiFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

/**
 * Two surfaces and no third: the *frame* (window bar, sidebar, review) and the
 * *paper* the Document lies on, which is the lighter of the two in either
 * scheme. Both are warm, and so is everything drawn on them, because a neutral
 * grey beside a cream sheet reads as a different application.
 */
const FRAME: TokenValue = ["#efebe4", "#131110"];
const PAPER: TokenValue = ["#faf8f5", "#1c1a18"];

/** Reader-specific tokens layered on neutral. Cast: Astryx TokenName is core-only. */
const readerTokens = {
  // Neutral ships a near-white placeholder accent; mdreadr owns the logo blue (#36A9E1).
  "--color-accent": ["#1c7ea8", "#5ebae7"],
  "--color-text-accent": ["#166b8f", "#7ecbef"],

  "--color-background-body": FRAME,
  "--color-background-surface": PAPER,
  "--color-background-card": ["#fffdfa", "#24211e"],
  "--color-background-popover": ["#fffdfa", "#24211e"],
  "--color-background-muted": ["#ebe6dd", "#282420"],
  // Toasts and tooltips. Neutral's are a grey and a pure white.
  "--color-background-inverted": ["#2b2620", "#f2ede6"],
  "--color-border": ["rgb(74 58 36 / 0.12)", "rgb(255 240 220 / 0.1)"],
  "--color-border-emphasized": ["#cfc7ba", "#544d45"],

  // Neutral's dark body text is pure #fff; the paper is warm, so tint it to
  // match (DESIGN §1: no pure black or white on either sheet).
  "--color-text-primary": ["#1a1714", "#f2ede6"],
  "--color-text-secondary": ["#5e574d", "#a79f94"],
  "--color-icon-primary": ["#1a1714", "#f2ede6"],
  "--color-icon-secondary": ["#6d655a", "#a79f94"],

  // 11px: the smallest size macOS itself sets a label in.
  "--font-size-xs": "0.6875rem",
  "--font-family-body": uiFamily,
  "--font-family-heading": uiFamily,

  "--reader-paper-bg": PAPER,
  "--reader-chrome-bg": ["rgb(250 248 245 / 0.92)", "rgb(28 26 24 / 0.92)"],
  // The chrome is translucent so the prose blurs under it; anything that
  // *covers* the chrome (the find bar) needs the same colour at full opacity,
  // or the controls it stands in for read through it.
  "--reader-chrome-bg-solid": PAPER,
  "--reader-prose-family":
    '"Source Serif 4 Variable", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
} satisfies Record<string, TokenValue>;

export const mdreadrTheme = defineTheme({
  name: "mdreadr",
  extends: neutralTheme,
  tokens: readerTokens as Partial<Record<TokenName, TokenValue>>,
});
