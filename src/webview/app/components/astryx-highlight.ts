import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { styleTags, tags } from "@lezer/highlight";
import { syntaxColor } from "../theme/syntax-slots.ts";

/**
 * Lezer tag -> astryx slot, the editor's half of the contract the reader's
 * `syntax-tokens` holds for Prism. Without it the editor borrows CodeMirror's
 * own palettes (`oneDark` in the dark, `defaultHighlightStyle` in the light)
 * and the same snippet changes colour when you switch between reading and
 * editing it.
 *
 * Tags inherit: styling `name` also styles `variableName` and `labelName`,
 * so only the children that land on a *different* slot are listed. Anything
 * absent falls back to the surrounding text colour, the same way an unmapped
 * Prism class does in the reader.
 */
const codeTags = [
  { tag: tags.comment, slot: "comment" },
  { tag: tags.keyword, slot: "keyword" },
  // `null`, `atom` and `bool` hang off `keyword`/`literal` in Lezer but read
  // as values, which is where Prism's `boolean` lands too.
  { tag: [tags.null, tags.atom, tags.bool, tags.unit, tags.color, tags.escape], slot: "constant" },
  { tag: tags.string, slot: "string" },
  { tag: [tags.regexp, tags.url], slot: "string" },
  { tag: tags.number, slot: "number" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], slot: "function" },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.macroName], slot: "type" },
  { tag: tags.name, slot: "variable" },
  { tag: tags.propertyName, slot: "property" },
  { tag: tags.attributeName, slot: "attribute" },
  { tag: tags.tagName, slot: "tag" },
  { tag: tags.operator, slot: "operator" },
  // `meta` carries the markers a markup grammar emits — the `#` of a heading,
  // the fence of a code block — which belong with the other punctuation.
  { tag: [tags.punctuation, tags.meta], slot: "punctuation" },
] as const;

/** Inline code only. The grammar tags the text of a whole fence `monospace` too. */
const inlineCode = tags.special(tags.monospace);

/**
 * Markdown source, coloured so its parts can be told apart at a glance: the
 * structure in the code palette, the words themselves in the text colour.
 */
const proseTags = [
  // First, so a link or a heading inside a quote still shows in its own colour.
  { tag: tags.quote, color: "var(--color-text-secondary)" },
  { tag: tags.heading, color: syntaxColor("keyword"), fontWeight: "bold" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.link, color: "var(--color-text-accent)" },
  { tag: tags.monospace, fontFamily: "var(--font-family-code)" },
  { tag: inlineCode, color: syntaxColor("string"), fontFamily: "var(--font-family-code)" },
  { tag: tags.invalid, color: "var(--color-text-red)" },
  { tag: tags.inserted, color: "var(--color-text-green)" },
  { tag: tags.deleted, color: "var(--color-text-red)" },
  { tag: tags.changed, color: "var(--color-text-yellow)" },
];

/**
 * Markdown as the reader renders it: GitHub's dialect, so a task box is a task
 * box and not a link, and a table is a table. A fence gets its own grammar,
 * loaded when one is met.
 */
export const readerMarkdown = () =>
  markdown({
    base: markdownLanguage,
    codeLanguages: languages,
    extensions: { props: [styleTags({ InlineCode: inlineCode, ListMark: tags.operator })] },
  });

/**
 * One style for both colour schemes: every custom property behind it is a
 * `light-dark()` pair, so the theme switch repaints without a second
 * `HighlightStyle` and without re-creating the editor's extensions.
 *
 * Order decides: the `#` of a heading is both heading and punctuation, and the
 * later rule wins. Tokens come last, so a marker stays quiet inside its prose.
 */
export const astryxHighlightStyle = HighlightStyle.define([
  ...proseTags,
  ...codeTags.map(({ tag, slot }) => ({ tag, color: syntaxColor(slot) })),
]);
