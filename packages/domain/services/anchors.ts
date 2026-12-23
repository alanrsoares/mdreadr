import type { BlockNode, InlineNode } from "@astryxdesign/core/Markdown/utils";
import type { BlockAnchor } from "../schemas/index.ts";
import {
  blockIdForCode,
  blockIdForHeading,
  blockIdForList,
  blockIdForParagraph,
  blockIdForTable,
  extractHeadings,
  type TocEntry,
  truncateAnchorLabel,
} from "./markdown.ts";
import { memoizeByContent, parseDocument } from "./parse.ts";

export type BlockSourceRange = {
  start: number;
  end: number;
};

export type PinnableBlock =
  | { kind: "paragraph"; text: string; range?: BlockSourceRange }
  | { kind: "code"; text: string; language: string | undefined; range?: BlockSourceRange }
  | { kind: "list"; text: string; range?: BlockSourceRange }
  | { kind: "table"; text: string; range?: BlockSourceRange };

export type HeadingStackEntry = { level: number; text: string };

export type HeadingPathResult = { stack: HeadingStackEntry[]; path: string[] };

export type ResolveBlockTextOptions = {
  isPinnableCode?: (language: string | undefined) => boolean;
};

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

export type ListNode = Extract<BlockNode, { type: "list" }>;
export type TableNode = Extract<BlockNode, { type: "table" }>;

export const listToText = (block: ListNode): string =>
  block.items
    .map((item) =>
      item.children
        .map((child) => (child.type === "paragraph" ? inlineToText(child.children) : ""))
        .join(" ")
        .trim(),
    )
    .join("\n");

export function tableToText(block: TableNode): string {
  const headers = block.headers.map((h) => inlineToText(h.children)).join(" | ");
  const rows = block.rows
    .map((row) => row.map((cell) => inlineToText(cell.children)).join(" | "))
    .join("\n");
  return `${headers}\n${rows}`;
}

/**
 * Walks parsed blocks in document order, same shape the reader's AnchorPlan
 * pins against. `isPinnableCode` lets a caller exclude fence languages it
 * renders specially (e.g. mermaid/math) instead of treating them as content;
 * defaults to including every code block.
 */
export function collectPinnableBlocks(
  blocks: readonly BlockNode[],
  isPinnableCode: (language: string | undefined) => boolean = () => true,
): PinnableBlock[] {
  const result: PinnableBlock[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case "paragraph":
        result.push({
          kind: "paragraph",
          text: inlineToText(block.children),
          range: block.range,
        });
        continue;
      case "codeblock":
        if (isPinnableCode(block.language)) {
          result.push({
            kind: "code",
            text: block.content,
            language: block.language,
            range: block.range,
          });
        }
        continue;
      case "list":
        result.push({
          kind: "list",
          text: listToText(block),
          range: block.range,
        });
        continue;
      case "table":
        result.push({
          kind: "table",
          text: tableToText(block),
          range: block.range,
        });
        continue;
      case "blockquote":
        for (const child of block.children) {
          if (child.type === "paragraph") {
            result.push({
              kind: "paragraph",
              text: inlineToText(child.children),
              range: child.range ?? block.range,
            });
          } else if (child.type === "codeblock" && isPinnableCode(child.language)) {
            result.push({
              kind: "code",
              text: child.content,
              language: child.language,
              range: child.range ?? block.range,
            });
          }
        }
        continue;
    }
  }

  return result;
}

export function headingPathForLevel(
  stack: HeadingStackEntry[],
  level: number,
  text: string,
): HeadingPathResult {
  let next = stack;
  while (next.length > 0 && (next.at(-1)?.level ?? 0) >= level) {
    next = next.slice(0, -1);
  }
  next = [...next, { level, text }];
  return { stack: next, path: next.map((item) => item.text) };
}

/** A block an Anchor can point at, with the id the reader stamps on it. */
export type IndexedBlock = {
  blockId: string;
  /** Short preview: the block's text, or a code block's first line. */
  label: string;
  /** Enclosing heading trail (a heading includes itself as the last entry). */
  headingPath: string[];
  /** The top-level block this came from: a blockquote, for the blocks inside one. */
  node: BlockNode;
} & (PinnableBlock | { kind: "heading"; text: string; entry: TocEntry; range?: BlockSourceRange });

export type DocumentIndex = {
  /** Every anchorable block, in document order. */
  blocks: readonly IndexedBlock[];
  byId: ReadonlyMap<string, IndexedBlock>;
};

const blockIdFor = (block: PinnableBlock, occurrence: number): string => {
  switch (block.kind) {
    case "paragraph":
      return blockIdForParagraph(block.text, occurrence);
    case "code":
      return blockIdForCode(block.text, block.language, occurrence);
    case "list":
      return blockIdForList(block.text, occurrence);
    case "table":
      return blockIdForTable(block.text, occurrence);
  }
};

/**
 * Every anchorable block and its id, worked out once per revision of a
 * Document. The one place ids are assigned: the reader, the inline editor and
 * the agent tools all look blocks up here, so they cannot disagree about which
 * block an Anchor means.
 */
export const indexDocument: (content: string) => DocumentIndex = memoizeByContent((content) => {
  const headings = extractHeadings(content);
  const occurrences = new Map<string, number>();
  const blocks: IndexedBlock[] = [];
  let headingIndex = 0;
  let headingStack: HeadingStackEntry[] = [];

  for (const node of parseDocument(content)) {
    if (node.type === "heading") {
      const entry = headings[headingIndex];
      headingIndex += 1;
      if (!entry) continue;
      const text = inlineToText(node.children);
      const { stack, path } = headingPathForLevel(headingStack, node.level, text);
      headingStack = stack;
      blocks.push({
        kind: "heading",
        blockId: blockIdForHeading(entry),
        label: truncateAnchorLabel(text),
        text,
        entry,
        headingPath: path,
        node,
        range: node.range,
      });
      continue;
    }

    const headingPath = headingStack.map((item) => item.text);
    for (const block of collectPinnableBlocks([node])) {
      const firstId = blockIdFor(block, 0);
      const occurrence = occurrences.get(firstId) ?? 0;
      occurrences.set(firstId, occurrence + 1);
      const preview = block.kind === "code" ? (block.text.split("\n")[0] ?? "") : block.text;
      blocks.push({
        ...block,
        blockId: blockIdFor(block, occurrence),
        label: truncateAnchorLabel(preview),
        headingPath,
        node,
      });
    }
  }

  return { blocks, byId: new Map(blocks.map((block) => [block.blockId, block])) };
});

function findBlock(
  content: string,
  anchor: BlockAnchor,
  options?: ResolveBlockTextOptions,
): IndexedBlock | undefined {
  const block = indexDocument(content).byId.get(anchor.blockId);
  if (block?.kind !== anchor.kind) return undefined;
  const isExcluded = block.kind === "code" && options?.isPinnableCode?.(block.language) === false;
  return isExcluded ? undefined : block;
}

/** A heading's own line and everything under it, down to the next one of its rank. */
function headingSection(content: string, { line, level }: TocEntry): string {
  const next = extractHeadings(content).find((entry) => entry.line > line && entry.level <= level);
  return content.split("\n").slice(line, next?.line).join("\n");
}

/**
 * Resolves the current text at a block Anchor against markdown content,
 * matching the same block-id assignment the reader's AnchorPlan uses
 * (paragraph/code content hash + occurrence, heading slug). Returns
 * `undefined` when the anchor no longer matches any block (the Document
 * changed since the anchor was captured).
 *
 * Known gap: this parses `content` as-is. The reader pins anchors against
 * `preprocessReaderMarkdown`'s output (GitHub badge rows, `<div align>`
 * wrappers, etc. get rewritten before parsing), so an anchor captured on a
 * heavily-preprocessed section may not resolve here even though it resolves
 * in the UI. Plain paragraphs/headings/code fences are unaffected.
 */
export function resolveBlockText(
  content: string,
  anchor: BlockAnchor,
  options?: ResolveBlockTextOptions,
): string | undefined {
  if (anchor.kind === "document") return content;

  const block = findBlock(content, anchor, options);
  return block?.kind === "heading" ? headingSection(content, block.entry) : block?.text;
}

/**
 * Finds the exact source range [start, end) of a block in markdown content.
 */
export function findBlockRange(
  content: string,
  anchor: BlockAnchor,
  options?: ResolveBlockTextOptions,
): BlockSourceRange | undefined {
  return anchor.kind === "document"
    ? { start: 0, end: content.length }
    : findBlock(content, anchor, options)?.range;
}

/**
 * Resolves the raw markdown source of an anchored block from the document.
 */
export function resolveBlockRawMarkdown(
  content: string,
  anchor: BlockAnchor,
  options?: ResolveBlockTextOptions,
): string | undefined {
  const range = findBlockRange(content, anchor, options);
  return !range ? undefined : content.slice(range.start, range.end);
}

/**
 * Replaces the exact source range of an anchored block in markdown content.
 */
export function applyBlockEdit(
  content: string,
  anchor: BlockAnchor,
  newBlockMarkdown: string,
  options?: ResolveBlockTextOptions,
): string | undefined {
  const range = findBlockRange(content, anchor, options);
  return !range
    ? undefined
    : `${content.slice(0, range.start)}${newBlockMarkdown}${content.slice(range.end)}`;
}

/** One anchorable block in the open document, ready to hand to propose_edit. */
export type DocumentBlockSummary = {
  kind: "heading" | "paragraph" | "code" | "list" | "table";
  /** The id to put in a BlockAnchor — no client-side hashing required. */
  blockId: string;
  /** Short preview: heading/paragraph text, or a code block's first line. */
  label: string;
  /** Enclosing heading trail (a heading includes itself as the last entry). */
  headingPath: string[];
  /** Fence language, for code blocks only. */
  language?: string;
};

/**
 * Lists every anchorable block in `content` in document order, with the exact
 * `blockId` the reader's AnchorPlan pins against. Lets an agent target a
 * specific block for `propose_edit`/`get_document_block` by reading it off this
 * list instead of reconstructing the content-hash id scheme by hand.
 *
 * Every id here resolves through `resolveBlockText`: both read `indexDocument`.
 */
export const listDocumentBlocks = (
  content: string,
  options?: ResolveBlockTextOptions,
): DocumentBlockSummary[] =>
  indexDocument(content).blocks.flatMap((block): DocumentBlockSummary[] => {
    const { kind, blockId, label, headingPath } = block;
    if (kind !== "code") return [{ kind, blockId, label, headingPath }];
    if (options?.isPinnableCode?.(block.language) === false) return [];
    return [{ kind, blockId, label, headingPath, language: block.language }];
  });
