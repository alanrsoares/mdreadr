import type { MarkdownComponents } from "@astryxdesign/core/Markdown";
import {
  type BlockAnchor,
  resolveBlockRawMarkdown,
  resolveSubBlockRawMarkdown,
  type SubBlockTarget,
  subBlockKey,
} from "@mdreadr/domain";
import { Children, type ComponentProps, type PropsWithChildren, type ReactNode } from "react";
import { InlineBlockEditor } from "../components/InlineBlockEditor.tsx";
import { isBlockOpen } from "../session/inline-edit.ts";
import { EditableBlock } from "../ui/editable-block.tsx";
import {
  ReaderBlockquote,
  ReaderCodeWrap,
  ReaderParagraph,
  readerHeadingByLevel,
} from "../ui/reader.tsx";
import { ReaderCodeBlock } from "./code-block.tsx";
import { ReaderImage, renderSpecialFence } from "./pipeline.tsx";
import type { AnchorSlot } from "./reader-blocks.ts";
import { AnchorSlotProvider, useAnchorSlot, useBlockScope } from "./render-context.ts";

export const blockClasses = (notedBlockIds: ReadonlySet<string>, blockId: string): string =>
  notedBlockIds.has(blockId) ? "reader-block-has-note" : "";

type BlockSourceEditorProps = {
  anchor: BlockAnchor;
  /** Source to edit when the exact range cannot be resolved in the document. */
  fallback: string;
  /** Edits one part of the block rather than all of it. */
  target?: SubBlockTarget;
};

/**
 * The inline editor for one anchored block, seeded with that block's exact
 * source range. Shared by every block kind so the seeding rule (real range,
 * else reconstructed fallback) lives in one place.
 */
export function BlockSourceEditor({ anchor, fallback, target }: BlockSourceEditorProps) {
  const { getContent, edit } = useBlockScope().render;
  const resolved = target
    ? resolveSubBlockRawMarkdown(getContent(), anchor, target)
    : resolveBlockRawMarkdown(getContent(), anchor);

  return (
    <InlineBlockEditor
      key={`${anchor.blockId}:${subBlockKey(target)}`}
      anchor={anchor}
      subKind={target?.kind}
      initialValue={resolved ?? fallback}
      onSave={(newMarkdown) => edit.apply(anchor, newMarkdown, target)}
      onCancel={edit.cancel}
      onDirtyChange={edit.dirtyChanged}
    />
  );
}

type AnchoredAttributes = { "data-block-id": string; className: string };

type AnchoredProps = {
  /** The block's markdown, for an editor whose source range cannot be found. */
  fallback: string;
  /** Draws the block. No Anchor for one that takes none, such as a nested quote. */
  children: (anchored?: AnchoredAttributes) => ReactNode;
};

/** One block at its Anchor: its open editor, or its rendering with the gutter controls. */
function Anchored({ fallback, children }: AnchoredProps) {
  const { open, notedBlockIds } = useBlockScope();
  const { anchor } = useAnchorSlot();
  if (!anchor) return children();

  const { blockId } = anchor;
  return isBlockOpen(open, blockId) ? (
    <BlockSourceEditor anchor={anchor} fallback={fallback} />
  ) : (
    <EditableBlock anchor={anchor}>
      {children({ "data-block-id": blockId, className: blockClasses(notedBlockIds, blockId) })}
    </EditableBlock>
  );
}

function textFromChildren(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(textFromChildren).join("");
  }
  if (children && typeof children === "object" && "props" in children) {
    const props = children.props as { children?: ReactNode };
    return textFromChildren(props.children);
  }
  return "";
}

type HeadingProps = { level: keyof typeof readerHeadingByLevel; children?: ReactNode };

function PinHeading({ level, children }: HeadingProps) {
  const Heading = readerHeadingByLevel[level];
  return (
    <Anchored fallback={`${"#".repeat(level)} ${textFromChildren(children)}`}>
      {(anchored) => (
        <Heading id={anchored?.["data-block-id"]} {...anchored}>
          {children}
        </Heading>
      )}
    </Anchored>
  );
}

function PinParagraph({ children }: PropsWithChildren) {
  return (
    <Anchored fallback={textFromChildren(children)}>
      {(anchored) => <ReaderParagraph {...anchored}>{children}</ReaderParagraph>}
    </Anchored>
  );
}

type CodeProps = { code: string; language?: string };

function PinCodeBlock({ code, language }: CodeProps) {
  const { resolveImageSrc } = useBlockScope().render;
  return (
    renderSpecialFence(language, code, { resolveImageSrc }) ?? (
      <Anchored fallback={`\`\`\`${language ?? ""}\n${code}\n\`\`\``}>
        {(anchored) => (
          <ReaderCodeWrap {...anchored}>
            <ReaderCodeBlock code={code} language={language} isCollapsible />
          </ReaderCodeWrap>
        )}
      </Anchored>
    )
  );
}

function PinImage({ src, alt }: Pick<ComponentProps<typeof ReaderImage>, "src" | "alt">) {
  return (
    <ReaderImage src={src} alt={alt} resolveImageSrc={useBlockScope().render.resolveImageSrc} />
  );
}

const noAnchor: AnchorSlot = {};

function PinBlockquote({ children }: PropsWithChildren) {
  const { children: slots } = useAnchorSlot();
  return (
    <ReaderBlockquote>
      {Children.map(children, (child, index) => (
        <AnchorSlotProvider value={slots?.[index] ?? noAnchor}>{child}</AnchorSlotProvider>
      ))}
    </ReaderBlockquote>
  );
}

/**
 * One constant map, not one built per render: React remounts everything under a
 * component whose identity changed, so building these inside a render threw away
 * every block (and redrew every diagram) each time an editor opened.
 */
export const pinComponents: Partial<MarkdownComponents> = {
  heading: PinHeading,
  paragraph: PinParagraph,
  code: PinCodeBlock,
  image: PinImage,
  blockquote: PinBlockquote,
};
