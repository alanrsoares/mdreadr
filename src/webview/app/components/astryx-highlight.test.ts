import { describe, expect, test } from "bun:test";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import type { Language } from "@codemirror/language";
import { highlightTree } from "@lezer/highlight";
import { astryxHighlightStyle, readerMarkdown } from "./astryx-highlight.ts";

const rules = (): string => astryxHighlightStyle.module?.getRules() ?? "";

/** The declarations that apply to the token covering `text`, in the order of the sheet. */
function declarationsFor(language: Language, code: string, text: string): string {
  const start = code.indexOf(text);
  expect(start).toBeGreaterThanOrEqual(0);

  const classNames = new Set<string>();
  highlightTree(language.parser.parse(code), astryxHighlightStyle, (from, to, classes) => {
    if (from > start || to < start + text.length) return;
    for (const className of classes.split(" ")) classNames.add(className);
  });

  return [...rules().matchAll(/\.(\S+) \{([^}]*)\}/g)]
    .filter(([, className = ""]) => classNames.has(className))
    .map(([, , declarations = ""]) => declarations)
    .join(" ");
}

const markdownLanguage = readerMarkdown().language;

/** The colour that shows: of the rules that apply, the last one in the sheet wins. */
const colorOf = (language: Language, code: string, text: string): string | undefined =>
  [...declarationsFor(language, code, text).matchAll(/color: ([^;]+);/g)].at(-1)?.[1];

describe("code tokens resolve to astryx slots", () => {
  const code = "const total = 1; // sum\nfunction add(x) { return 'a'; }";

  test.each([
    ["const", "keyword"],
    ["total", "variable"],
    ["1", "number"],
    ["// sum", "comment"],
    ["'a'", "string"],
    ["add", "function"],
  ])("%s paints with the %s slot", (text, slot) => {
    expect(declarationsFor(javascriptLanguage, code, text)).toContain(
      `color: var(--color-syntax-${slot});`,
    );
  });

  test("no colour is hard-coded past the theme", () => {
    const colors = [...rules().matchAll(/color: ([^;]+);/g)].map((match) => match[1]);
    expect(colors.length).toBeGreaterThan(0);
    for (const color of colors) expect(color).toMatch(/^var\(--color-/);
  });
});

describe("markdown prose keeps its shape", () => {
  test("a heading is bold", () => {
    expect(declarationsFor(markdownLanguage, "# Title\n", "Title")).toContain("font-weight: bold;");
  });

  test("emphasis is slanted, and takes no colour of its own", () => {
    const declarations = declarationsFor(markdownLanguage, "text *lean* here\n", "lean");
    expect(declarations).toContain("font-style: italic;");
    expect(declarations).not.toContain("color:");
  });

  test.each([
    ["# Title\n", "#", "punctuation"],
    ["# Title\n", "Title", "keyword"],
    ["- item\n", "-", "operator"],
    ["- [x] done\n", "[x]", "constant"],
    ["run `bun` now\n", "bun", "string"],
    ["see [plan](plan.md)\n", "plan.md", "string"],
    ["> run `bun` now\n", "bun", "string"],
    ["> # Title\n", "Title", "keyword"],
    ["| a | b |\n|---|---|\n| 1 | 2 |\n", "|---|---|", "punctuation"],
  ])("in %j, %s shows in the %s colour", (code, text, slot) => {
    expect(colorOf(markdownLanguage, code, text)).toBe(`var(--color-syntax-${slot})`);
  });

  test("a link in a quote keeps the link colour, and the words stay quiet", () => {
    const quote = "> see [plan](plan.md)\n";
    expect(colorOf(markdownLanguage, quote, "plan")).toBe("var(--color-text-accent)");
    expect(colorOf(markdownLanguage, quote, "see")).toBe("var(--color-text-secondary)");
  });

  test("inline code keeps the code font", () => {
    expect(declarationsFor(markdownLanguage, "run `bun` now\n", "bun")).toContain(
      "font-family: var(--font-family-code);",
    );
  });

  test("plain text in a fence is not taken for inline code", () => {
    expect(colorOf(markdownLanguage, "```\nplain\n```\n", "plain")).toBeUndefined();
  });
});
