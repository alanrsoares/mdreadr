import { Markdown } from "@astryxdesign/core/Markdown";
import {
  type BlockAnchor,
  mapTailTarget,
  type Note,
  resolveSubBlockRawMarkdown,
  type SubBlockTarget,
  splitAroundSubBlock,
  subBlockKey,
  toggleTask,
} from "@mdreadr/domain";
import { match } from "@onrails/pattern";
import { isErr } from "@onrails/result";
import { type MouseEvent, memo, useCallback, useMemo, useRef, useState } from "react";
import {
  callAttentionToInlineEditor,
  focusBlockAtIndex,
  indexOfBlock,
  scrollToHeadingSlug,
} from "../markdown/anchors.ts";
import { resolveReaderLink } from "../markdown/document-links.ts";
import { BlockSourceEditor, blockClasses, pinComponents } from "../markdown/pin-components.tsx";
import {
  createAssetResolver,
  createReaderInlinePlugins,
  preprocessReaderMarkdown,
} from "../markdown/pipeline.tsx";
import {
  blockIdsIn,
  type ReaderBlock,
  readerBlocks,
  reuseBlocks,
} from "../markdown/reader-blocks.ts";
import {
  AnchorSlotProvider,
  type BlockScope,
  BlockScopeProvider,
  type RenderContext,
} from "../markdown/render-context.ts";
import {
  type InlineEditState,
  isBlockOpen,
  openInlineEdit,
  openTargetIn,
} from "../session/inline-edit.ts";
import { useApplyInlineEdit } from "../session/inline-edit-context.tsx";
import { openExternalLink } from "../session/open-external.ts";
import { requestFragment } from "../session/pending-fragment.ts";
import { useFontSettings } from "../theme/FontSettingsContext.tsx";
import { getReaderMeasurePx } from "../theme/measure.ts";
import { getApiBase } from "../treaty.ts";
import { EditableBlock } from "../ui/editable-block.tsx";
import { ReaderArticle, ReaderBlockWrap, ReaderFlow } from "../ui/reader.tsx";

type SourceProps = {
  source: string;
  block: ReaderBlock;
  render: RenderContext;
  measurePx: number;
  /** Set for a block whose parts take Anchors; a list or table is anchored whole. */
  components?: typeof pinComponents;
};

/** Markdown for one block, or a slice of one, with the Document's link definitions. */
const BlockMarkdown = ({ source, block, render, measurePx, components }: SourceProps) => (
  <Markdown
    className="reader-flow"
    data-heading-level={block.headingLevel}
    contentWidth={measurePx}
    autolink="gfm"
    components={components}
    inlinePlugins={render.inlinePlugins}
  >
    {block.definitions ? `${source}\n\n${block.definitions}` : source}
  </Markdown>
);

type BlockViewProps = {
  block: ReaderBlock;
  render: RenderContext;
  measurePx: number;
  /** The open editor when it is in this block, else `null`. */
  open: InlineEditState;
  /** Ids in here that carry a Note, space-separated so an equal set compares equal. */
  notedIds: string;
};

type PartedBlockProps = BlockScope & Pick<BlockViewProps, "block" | "measurePx">;

/** A list or a table: anchored whole, edited whole or by the part pointed at. */
function PartedBlock({ block, render, measurePx, open, notedBlockIds }: PartedBlockProps) {
  const { anchor } = block.slot;
  const markdown = { block, render, measurePx };
  if (!anchor) return <BlockMarkdown {...markdown} source={block.source} />;

  const subKind = block.kind === "list" ? ("list-item" as const) : ("table-row" as const);

  if (!isBlockOpen(open, anchor.blockId)) {
    return (
      <EditableBlock anchor={anchor} subKind={subKind}>
        <ReaderBlockWrap
          data-block-id={anchor.blockId}
          className={blockClasses(notedBlockIds, anchor.blockId)}
        >
          <BlockMarkdown {...markdown} source={block.source} />
        </ReaderBlockWrap>
      </EditableBlock>
    );
  }

  const editingTarget = openTargetIn(open, anchor.blockId);
  // A part of the block is open: the rest of it stays rendered around the
  // editor, sliced out of the block's own source so ordered markers keep their
  // numbers and the table keeps its columns.
  const split = editingTarget ? splitAroundSubBlock(block.source, editingTarget) : undefined;
  // Named apart so the tail's coordinate map and the tail's source reach the
  // rendered slice as the one thing they are.
  const after = split?.after;
  const keySuffix = subBlockKey(editingTarget);

  return (
    <>
      {split?.before ? (
        <EditableBlock key={`before:${keySuffix}`} anchor={anchor} subKind={subKind}>
          <BlockMarkdown {...markdown} source={split.before} />
        </EditableBlock>
      ) : null}
      <BlockSourceEditor
        key={keySuffix}
        anchor={anchor}
        // No split: the whole block is being edited, or the part it named is
        // gone, and the block's source is the honest seed.
        {...(split && editingTarget ? { target: editingTarget } : {})}
        fallback={split?.source ?? block.source}
      />
      {after ? (
        <EditableBlock
          key={`after:${keySuffix}`}
          anchor={anchor}
          mapSubTarget={(target) => mapTailTarget(after, target)}
          subKind={subKind}
        >
          <BlockMarkdown {...markdown} source={after.source} />
        </EditableBlock>
      ) : null}
    </>
  );
}

/**
 * One top-level block. Memoized, and handed only what concerns this block, so
 * opening an editor, adding a Note or editing a paragraph redraws that block
 * and not the Document around it.
 */
const BlockView = memo(function BlockView({
  block,
  render,
  measurePx,
  open,
  notedIds,
}: BlockViewProps) {
  const scope = useMemo<BlockScope>(
    () => ({ render, open, notedBlockIds: new Set(notedIds.split(" ")) }),
    [render, open, notedIds],
  );

  return (
    <BlockScopeProvider value={scope}>
      <AnchorSlotProvider value={block.slot}>
        {block.kind === "flow" ? (
          <BlockMarkdown
            block={block}
            render={render}
            measurePx={measurePx}
            source={block.source}
            components={pinComponents}
          />
        ) : (
          <PartedBlock block={block} measurePx={measurePx} {...scope} />
        )}
      </AnchorSlotProvider>
    </BlockScopeProvider>
  );
});

type MarkdownViewProps = {
  content: string;
  notes: Note[];
  documentPath?: string;
  onPinBlock?: (anchor: BlockAnchor) => void;
  /** Opens another Document in a Tab, for links between markdown files. */
  onOpenDocument?: (path: string) => void;
};

export const MarkdownView = memo(function MarkdownView({
  content,
  notes,
  documentPath,
  onPinBlock,
  onOpenDocument,
}: MarkdownViewProps) {
  const { readerFontSize, readerFontFamily } = useFontSettings();
  // Reached through context rather than a prop: only the open editor uses it,
  // and every layer between here and the Tab that owns the Draft would
  // otherwise have to name it.
  const applyInlineEdit = useApplyInlineEdit();
  const measurePx = getReaderMeasurePx(readerFontSize, readerFontFamily);
  /** The open Inline Edit. Every decision about it — the one-at-a-time rule,
   *  the refusal, the index focus returns to — lives in `session/inline-edit`. */
  const [openEdit, setOpenEdit] = useState<InlineEditState>(null);
  // Dirtiness rides in a ref rather than in the state beside it: it changes on
  // every keystroke, and rendering on that would rebuild the whole Document.
  const isEditorDirtyRef = useRef(false);
  // Read when a gesture lands, so the handlers below never change identity: a
  // handler that did would redraw every block that holds it.
  const latest = useRef({ content, openEdit, applyInlineEdit, onPinBlock });
  latest.current = { content, openEdit, applyInlineEdit, onPinBlock };

  const drawnRef = useRef<ReaderBlock[]>([]);
  const blocks = useMemo(() => {
    drawnRef.current = reuseBlocks(
      drawnRef.current,
      readerBlocks(preprocessReaderMarkdown(content)),
    );
    return drawnRef.current;
  }, [content]);
  const notedBlockIds = useMemo(() => new Set(notes.map((note) => note.anchor.blockId)), [notes]);
  const resolveImageSrc = useMemo(
    () => createAssetResolver(getApiBase(), documentPath),
    [documentPath],
  );
  const inlinePlugins = useMemo(
    () => createReaderInlinePlugins(resolveImageSrc),
    [resolveImageSrc],
  );

  /**
   * Links are handled here, delegated, rather than through a `link` component
   * override: list and table segments render without the override, and that is
   * exactly where a Document's links to its neighbours tend to live.
   */
  const handleClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const link = event.target instanceof HTMLElement ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;

      // The attribute, not `link.href`: the DOM resolves a relative href
      // against the webview's own bundle url (`views://mainview/CONTEXT.md`),
      // which is exactly the navigation being prevented.
      const target = resolveReaderLink(link.getAttribute("href") ?? "", documentPath);

      match(target)
        // Left to the browser: absolute urls, other file types, unresolvable
        // relative paths.
        .with({ kind: "other" }, () => undefined)
        .with({ kind: "fragment" }, ({ id }) => {
          event.preventDefault();
          scrollToHeadingSlug(id);
        })
        .with({ kind: "document" }, ({ path, fragment }) => {
          // Prevented even with no handler wired: following the link would
          // navigate the app off its own bundle and lose the session.
          event.preventDefault();
          // Handed over before the open, not after: the Tab that applies it
          // renders on its own schedule, once the Document has loaded.
          if (fragment) requestFragment(path, fragment);
          onOpenDocument?.(path);
        })
        .with({ kind: "external" }, ({ url }) => {
          event.preventDefault();
          void openExternalLink(url);
        })
        .exhaustive();
    },
    [documentPath, onOpenDocument],
  );

  /** Fills in the native tooltip the first time a link is hovered: a reader
   *  cannot otherwise see where a link goes, and there is no status bar. */
  const handleMouseOver = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const link = event.target instanceof HTMLElement ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.title) return;

      const href = link.getAttribute("href") ?? "";
      const target = resolveReaderLink(href, documentPath);
      link.title = match(target)
        .with({ kind: "external" }, ({ url }) => url)
        .with({ kind: "document" }, ({ path }) => path)
        .with({ kind: "fragment" }, ({ id }) => `On this page: ${id}`)
        .with({ kind: "other" }, () => href)
        .exhaustive();
    },
    [documentPath],
  );

  /** Hands focus from the closing editor back to the block it replaced. Two
   *  frames: the first is React's commit, the second is when the restored block
   *  is really in the DOM to receive focus. */
  const closeEditor = useCallback((flashClassName?: string) => {
    const index = latest.current.openEdit?.returnIndex ?? -1;
    setOpenEdit(null);
    if (index < 0) return;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => focusBlockAtIndex(index, flashClassName));
    });
  }, []);

  const startEditing = useCallback((anchor: BlockAnchor, target: SubBlockTarget | null) => {
    const opened = openInlineEdit(
      { open: latest.current.openEdit, isDirty: isEditorDirtyRef.current },
      { blockId: anchor.blockId, target, returnIndex: indexOfBlock(anchor.blockId) },
    );
    if (isErr(opened)) {
      // Refused: the open editor holds the only copy of its text, so it gets
      // the nudge rather than being replaced by the block that asked.
      callAttentionToInlineEditor();
      return;
    }
    setOpenEdit(opened.value);
  }, []);

  const canPin = onPinBlock !== undefined;
  const render = useMemo<RenderContext>(
    () => ({
      getContent: () => latest.current.content,
      resolveImageSrc,
      inlinePlugins,
      onPinBlock: canPin ? (anchor) => latest.current.onPinBlock?.(anchor) : undefined,
      edit: {
        start: (anchor) => startEditing(anchor, null),
        startSub: startEditing,
        toggleTask: (anchor, target) => {
          const { content, openEdit, applyInlineEdit } = latest.current;
          // Redrawing the list could take an open editor's text with it.
          if (openEdit && isEditorDirtyRef.current) {
            callAttentionToInlineEditor();
            return false;
          }
          const item = resolveSubBlockRawMarkdown(content, anchor, target);
          const toggled = item === undefined ? undefined : toggleTask(item);
          if (toggled === undefined) return false;
          setOpenEdit(null);
          return !isErr(applyInlineEdit(anchor, toggled, target));
        },
        apply: (anchor, newMarkdown, target) => {
          const applied = latest.current.applyInlineEdit(anchor, newMarkdown, target);
          if (!isErr(applied)) closeEditor("reader-block-edit-flash");
          return applied;
        },
        cancel: () => closeEditor(),
        dirtyChanged: (isDirty) => {
          isEditorDirtyRef.current = isDirty;
        },
      },
    }),
    [resolveImageSrc, inlinePlugins, canPin, startEditing, closeEditor],
  );

  return (
    <ReaderArticle onClick={handleClick} onMouseOver={handleMouseOver}>
      <ReaderFlow>
        {blocks.map((block) => {
          const ids = blockIdsIn(block);
          return (
            <BlockView
              key={block.key}
              block={block}
              render={render}
              measurePx={measurePx}
              open={openEdit && ids.includes(openEdit.blockId) ? openEdit : null}
              notedIds={ids.filter((id) => notedBlockIds.has(id)).join(" ")}
            />
          );
        })}
      </ReaderFlow>
    </ReaderArticle>
  );
});
