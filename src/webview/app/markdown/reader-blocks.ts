import {
  type BlockAnchor,
  hashBlockContent,
  type IndexedBlock,
  indexDocument,
  parseDocument,
} from "@mdreadr/domain";
import { isSpecialFence } from "./pipeline.tsx";

/**
 * The Anchor a rendered block carries, if it takes one. A blockquote carries
 * none itself; its children have theirs, by position.
 */
export type AnchorSlot = { anchor?: BlockAnchor; children?: readonly AnchorSlot[] };

/** One top-level block of a Document: what the reader draws, memoizes and keys on. */
export type ReaderBlock = {
  /** Stable across revisions for as long as the block's own content is. */
  key: string;
  kind: "flow" | "list" | "table";
  source: string;
  /** The Document's link reference definitions, when this block may use them. */
  definitions: string;
  headingLevel?: number;
  slot: AnchorSlot;
};

type ParsedBlock = ReturnType<typeof parseDocument>[number];

const anchorOf = (block: IndexedBlock): BlockAnchor => ({
  kind: block.kind,
  blockId: block.blockId,
  label: block.label,
  ...(block.kind === "heading" ? { headingPath: block.headingPath } : {}),
});

/** `indexed` holds the block's own Anchors, in order: one, or one per quoted child. */
function slotFor(node: ParsedBlock, indexed: readonly IndexedBlock[]): AnchorSlot {
  const slotOf = (block: IndexedBlock | undefined): AnchorSlot =>
    // Drawn by its own renderer (a diagram, a formula), which takes no Anchor.
    !block || (block.kind === "code" && isSpecialFence(block.language))
      ? {}
      : { anchor: anchorOf(block) };

  if (node.type !== "blockquote") return slotOf(indexed[0]);

  let next = 0;
  return {
    children: node.children.map((child) =>
      child.type === "paragraph" || child.type === "codeblock" ? slotOf(indexed[next++]) : {},
    ),
  };
}

/**
 * Splits a *prepared* Document into the blocks the reader draws, each with its
 * Anchor already attached. Identity is data here, not the order React happens
 * to render in, so one block can redraw without the rest of the Document.
 */
export function readerBlocks(prepared: string): ReaderBlock[] {
  const indexedByNode = Map.groupBy(indexDocument(prepared).blocks, (block) => block.node);
  const nodes = parseDocument(prepared).flatMap((node) =>
    // `parseDocument` asks for ranges, so a top-level block always has one.
    node.range ? [{ node, ...node.range }] : [],
  );

  // The parser consumes definitions without producing a block, so they are what
  // is left between the blocks. A block parsed on its own needs them back.
  const definitions = [...nodes.map(({ start }) => start), prepared.length]
    .map((start, index) => prepared.slice(nodes[index - 1]?.end ?? 0, start).trim())
    .filter(Boolean)
    .join("\n");

  const occurrences = new Map<string, number>();
  return nodes.map(({ node, start, end }) => {
    const source = prepared.slice(start, end);
    const slot = slotFor(node, indexedByNode.get(node) ?? []);
    const unanchoredKey = `${node.type}-${hashBlockContent(source)}`;
    const occurrence = occurrences.get(unanchoredKey) ?? 0;
    if (!slot.anchor) occurrences.set(unanchoredKey, occurrence + 1);

    return {
      key: slot.anchor?.blockId ?? `${unanchoredKey}-${occurrence}`,
      kind: node.type === "list" || node.type === "table" ? node.type : "flow",
      source,
      definitions: node.type !== "codeblock" && source.includes("[") ? definitions : "",
      headingLevel: node.type === "heading" ? node.level : undefined,
      slot,
    };
  });
}

/**
 * Hands back the previous object for every block that did not change, so a
 * memoized block view can tell at a glance that it has nothing to redraw.
 */
export function reuseBlocks(
  previous: readonly ReaderBlock[],
  next: readonly ReaderBlock[],
): ReaderBlock[] {
  const byKey = new Map(previous.map((block) => [block.key, block]));
  return next.map((block) => {
    const before = byKey.get(block.key);
    return before && JSON.stringify(before) === JSON.stringify(block) ? before : block;
  });
}

const anchorsIn = (slot: AnchorSlot): BlockAnchor[] => [
  ...(slot.anchor ? [slot.anchor] : []),
  ...(slot.children ?? []).flatMap(anchorsIn),
];

/** The ids of every Anchor in a block: one, or one per anchored child of a quote. */
export const blockIdsIn = (block: ReaderBlock): string[] =>
  anchorsIn(block.slot).map((anchor) => anchor.blockId);
