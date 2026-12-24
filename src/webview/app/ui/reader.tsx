import tw from "@styled-cva/react";

export const ReaderArticle = tw.article`reader-prose w-full min-w-0 font-[family-name:var(--reader-prose-family)]`;

// `--reader-measure` is the measure, set by MarkdownView from the reader font
// size and prose family. It has to be repeated per block rather than set on the
// article, because code blocks, tables and images stay full width.
const measure = "max-w-[var(--reader-measure,none)]";

const headingTypography = [
  measure,
  "scroll-mt-20 font-[family-name:var(--reader-heading-family,var(--font-family-heading))] text-[var(--color-text-primary)]",
];

export const ReaderH1 = tw.h1([headingTypography, "text-[2.125em] leading-[1.25] font-semibold"]);

export const ReaderH2 = tw.h2([headingTypography, "text-[1.625em] leading-[1.3] font-semibold"]);

export const ReaderH3 = tw.h3([headingTypography, "text-[1.35em] leading-[1.35] font-bold"]);

export const ReaderH4 = tw.h4([headingTypography, "text-[1.15em] leading-[1.4] font-bold"]);

// h5/h6 stop shrinking at body size — below that they read as smaller than the
// prose they introduce. Rank comes from case, colour, and tracking instead.
const deepHeadingTypography = [
  measure,
  "scroll-mt-20 font-[family-name:var(--reader-heading-family,var(--font-family-heading))] text-[1em] leading-[1.5] tracking-[0.07em] uppercase",
];

export const ReaderH5 = tw.h5([
  deepHeadingTypography,
  "font-semibold text-[var(--color-text-primary)]",
]);

export const ReaderH6 = tw.h6([
  deepHeadingTypography,
  "font-medium text-[var(--color-text-secondary)]",
]);

export const readerHeadingByLevel = {
  1: ReaderH1,
  2: ReaderH2,
  3: ReaderH3,
  4: ReaderH4,
  5: ReaderH5,
  6: ReaderH6,
} as const;

// `--reader-measure` is a px value derived from the reader font size, so it is
// the only cap on the column. A ch-based one here was tried and fought it — px
// won at large sizes, ch at small ones, so line length swung across the range.
export const ReaderParagraph = tw.div([
  measure,
  "font-[family-name:var(--reader-prose-family)]",
  "leading-[var(--text-body-leading)]",
  "text-[length:var(--text-body-size)] text-[var(--color-text-primary)]",
]);

export const ReaderCodeWrap = tw.div`min-w-0`;

export const ReaderBlockquote = tw.blockquote([
  measure,
  "reader-blockquote border-l-2 border-solid",
  "border-[var(--color-border-emphasized)] pl-4",
  "text-[var(--color-text-secondary)]",
]);

export const ReaderRaw = tw.div`w-full min-w-0`;

export const ReaderEditor = tw.div(
  "reader-editor flex h-full min-h-0 w-full min-w-0 flex-col font-[family-name:var(--font-family-code)] [&_.cm-editor]:h-full [&_.cm-theme]:h-full",
);

export const ReaderFlow = tw.div("reader-flow min-w-0");

export const ReaderBlockWrap = tw.div("min-w-0");

// An image Document: centred in the well, never larger than it, and never
// upscaled past its own pixels — a 16px icon stays a 16px icon.
export const ReaderImageFrame = tw.div(
  "flex h-full min-h-0 w-full flex-1 items-center justify-center p-8",
);

export const ReaderImage = tw.img("max-h-full max-w-full object-contain");
