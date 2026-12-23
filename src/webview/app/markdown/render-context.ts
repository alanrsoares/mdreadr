import type { MarkdownInlinePlugin } from "@astryxdesign/core/Markdown";
import type { BlockAnchor } from "@mdreadr/domain";
import { createContext, useContext } from "react";
import type { InlineEditHandle, InlineEditState } from "../session/inline-edit.ts";
import type { ImageSrcResolver } from "./pipeline.tsx";
import type { AnchorSlot } from "./reader-blocks.ts";

/**
 * What rendering one Document needs. Every field is stable while the Document
 * is open, which is what lets a block skip a redraw: anything that changes
 * under the reader (the text, the open editor, the Notes) is either read at the
 * moment of a gesture or handed only to the blocks it concerns.
 */
export type RenderContext = {
  /** The Document's current source, for the copy actions and editor seeding. */
  getContent: () => string;
  resolveImageSrc: ImageSrcResolver;
  inlinePlugins: MarkdownInlinePlugin[];
  edit: InlineEditHandle;
  /**
   * Anchors a Note to a block. The one honest optional: an unsaved drop has no
   * Document on disk for a Note to point at, so its blocks offer no pin.
   */
  onPinBlock?: (anchor: BlockAnchor) => void;
};

/** The render context, plus what is true of this one block right now. */
export type BlockScope = {
  render: RenderContext;
  /** The open editor when it is in this block, else `null`. */
  open: InlineEditState;
  /** The blocks in here that carry a Note, so the margin can say so. */
  notedBlockIds: ReadonlySet<string>;
};

const BlockScopeContext = createContext<BlockScope | null>(null);
export const BlockScopeProvider = BlockScopeContext.Provider;

export function useBlockScope(): BlockScope {
  const scope = useContext(BlockScopeContext);
  if (!scope) throw new Error("A reader block rendered outside its BlockScopeProvider");
  return scope;
}

const AnchorSlotContext = createContext<AnchorSlot>({});
export const AnchorSlotProvider = AnchorSlotContext.Provider;
export const useAnchorSlot = (): AnchorSlot => useContext(AnchorSlotContext);
