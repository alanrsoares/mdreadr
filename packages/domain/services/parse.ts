import { type BlockNode, type InlineNode, parseMarkdown } from "@astryxdesign/core/Markdown/utils";

/** Enough for a few open Documents, each read both as saved and as prepared for the reader. */
const CACHED_REVISIONS = 8;

/**
 * Remembers a pure function of a Document's text for the last few revisions.
 * Every block on screen asks the same questions of the same text, so without
 * this the cost of drawing a Document grows with the square of its length.
 */
export function memoizeByContent<T extends object>(
  compute: (content: string) => T,
): (content: string) => T {
  const cache = new Map<string, T>();

  return (content) => {
    const value = cache.get(content) ?? compute(content);
    // Re-inserted on a hit too, so the first key is always the least recent.
    cache.delete(content);
    cache.set(content, value);
    const [oldest] = cache.keys();
    if (cache.size > CACHED_REVISIONS && oldest !== undefined) cache.delete(oldest);
    return value;
  };
}

/** The Document's blocks, with source ranges. Shared between callers: read, never mutate. */
export const parseDocument: (content: string) => readonly BlockNode[] = memoizeByContent(
  (content) => parseMarkdown(content, { sourceRanges: true, autolink: "gfm" }),
);

/** What inline markdown says, without the marks that style it. */
export const inlineToText = (nodes: InlineNode[]): string =>
  nodes
    .map((node) => {
      switch (node.type) {
        case "text":
          return node.content;
        case "code":
          return node.content;
        case "break":
          return " ";
        case "link":
        case "bold":
        case "italic":
        case "strikethrough":
          return inlineToText(node.children);
        case "image":
          return node.alt;
        case "citation":
          return node.sourceId;
        default:
          return "";
      }
    })
    .join("");
