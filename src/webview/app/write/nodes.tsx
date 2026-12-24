import { CodeHighlightNode, CodeNode } from "@lexical/code";
import { LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { TableCellNode, TableNode, TableRowNode } from "@lexical/table";
import {
  $applyNodeReplacement,
  $getNodeByKey,
  DecoratorNode,
  type EditorConfig,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type SerializedTextNode,
  type Spread,
  TextNode,
} from "lexical";
import { createContext, type ReactNode, useContext } from "react";
import { DANGEROUS_URL_PATTERN, type ImageSrcResolver } from "../markdown/assets.ts";

/**
 * Rewrites Document-relative image sources for display only. The node keeps the
 * source exactly as written, so exporting never changes the markdown.
 */
export const ImageSrcContext = createContext<ImageSrcResolver>((src) => src);

type SerializedImageNode = Spread<
  { src: string; alt: string; title: string | null },
  SerializedLexicalNode
>;

type WriteImageProps = { src: string; alt: string; title: string | null };

/** Renders an image through the Document-relative resolver, or its alt text when unsafe. */
function WriteImage({ src, alt, title }: WriteImageProps) {
  const resolve = useContext(ImageSrcContext);
  // Same policy as Preview: a script-bearing source shows its alt text instead.
  if (DANGEROUS_URL_PATTERN.test(src.trim())) return <span>{alt}</span>;
  return <img src={resolve(src)} alt={alt} title={title ?? undefined} draggable={false} />;
}

/** An inline image, `![alt](src "title")`, shown rather than edited. */
export class ImageNode extends DecoratorNode<ReactNode> {
  __src: string;
  __alt: string;
  __title: string | null;

  static override getType(): string {
    return "image";
  }

  static override clone(node: ImageNode): ImageNode {
    return new ImageNode(node.__src, node.__alt, node.__title, node.__key);
  }

  static override importJSON(serialized: SerializedImageNode): ImageNode {
    return $createImageNode(serialized.src, serialized.alt, serialized.title);
  }

  constructor(src: string, alt: string, title: string | null, key?: NodeKey) {
    super(key);
    this.__src = src;
    this.__alt = alt;
    this.__title = title;
  }

  override exportJSON(): SerializedImageNode {
    return {
      ...super.exportJSON(),
      src: this.__src,
      alt: this.__alt,
      title: this.__title,
    };
  }

  getSrc(): string {
    return this.getLatest().__src;
  }

  getAlt(): string {
    return this.getLatest().__alt;
  }

  getTitle(): string | null {
    return this.getLatest().__title;
  }

  override createDOM(_config: EditorConfig): HTMLElement {
    const span = document.createElement("span");
    span.className = "write-image";
    return span;
  }

  override updateDOM(): false {
    return false;
  }

  override isInline(): boolean {
    return true;
  }

  override getTextContent(): string {
    return this.getAlt();
  }

  override decorate(): ReactNode {
    return <WriteImage src={this.__src} alt={this.__alt} title={this.__title} />;
  }
}

export const $createImageNode = (src: string, alt: string, title: string | null): ImageNode =>
  $applyNodeReplacement(new ImageNode(src, alt, title));

export const $isImageNode = (node: LexicalNode | null | undefined): node is ImageNode =>
  node instanceof ImageNode;

type SerializedTaskNode = Spread<{ checked: boolean }, SerializedLexicalNode>;

type TaskBoxProps = { nodeKey: NodeKey; checked: boolean };

/** The checkbox of a task item. Ticking it is an ordinary, undoable edit. */
function TaskBox({ nodeKey, checked }: TaskBoxProps) {
  const [editor] = useLexicalComposerContext();
  const toggle = () =>
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if ($isTaskNode(node)) node.toggle();
    });
  return <input type="checkbox" aria-label="Done" checked={checked} onChange={toggle} />;
}

/**
 * The `[ ]` or `[x]` that opens a task item. Lexical has a check list of its
 * own, but there every item is a task, so a list that mixes tasks with plain
 * or numbered items would be split up and rewritten.
 */
export class TaskNode extends DecoratorNode<ReactNode> {
  __checked: boolean;

  static override getType(): string {
    return "task";
  }

  static override clone(node: TaskNode): TaskNode {
    return new TaskNode(node.__checked, node.__key);
  }

  static override importJSON(serialized: SerializedTaskNode): TaskNode {
    return $createTaskNode(serialized.checked);
  }

  constructor(checked: boolean, key?: NodeKey) {
    super(key);
    this.__checked = checked;
  }

  override exportJSON(): SerializedTaskNode {
    return { ...super.exportJSON(), checked: this.__checked };
  }

  toggle(): void {
    const writable = this.getWritable();
    writable.__checked = !writable.__checked;
  }

  override createDOM(_config: EditorConfig): HTMLElement {
    const span = document.createElement("span");
    span.className = "write-task";
    return span;
  }

  override updateDOM(): false {
    return false;
  }

  override isInline(): boolean {
    return true;
  }

  override getTextContent(): string {
    return this.getLatest().__checked ? "[x]" : "[ ]";
  }

  override decorate(): ReactNode {
    return <TaskBox nodeKey={this.__key} checked={this.__checked} />;
  }
}

export const $createTaskNode = (checked: boolean): TaskNode =>
  $applyNodeReplacement(new TaskNode(checked));

export const $isTaskNode = (node: LexicalNode | null | undefined): node is TaskNode =>
  node instanceof TaskNode;

/**
 * Markdown that Write mode shows as text because it has no richer form for it:
 * an HTML tag, an autolink, a reference label. Plain text is escaped on export,
 * which would turn `<kbd>` into the characters of a tag; this is written back
 * exactly as it was read.
 */
export class VerbatimNode extends TextNode {
  static override getType(): string {
    return "verbatim";
  }

  static override clone(node: VerbatimNode): VerbatimNode {
    return new VerbatimNode(node.__text, node.__key);
  }

  static override importJSON(serialized: SerializedTextNode): VerbatimNode {
    return $createVerbatimNode("").updateFromJSON(serialized);
  }

  /** Text typed at either edge is ordinary text, not more of the tag. */
  override canInsertTextBefore(): boolean {
    return false;
  }

  override canInsertTextAfter(): boolean {
    return false;
  }
}

export const $createVerbatimNode = (text: string): VerbatimNode =>
  $applyNodeReplacement(new VerbatimNode(text));

export const $isVerbatimNode = (node: LexicalNode | null | undefined): node is VerbatimNode =>
  node instanceof VerbatimNode;

/** One node set for the editor and for headless round-trips in tests. */
export const WRITE_NODES = [
  HeadingNode,
  QuoteNode,
  ListNode,
  ListItemNode,
  CodeNode,
  CodeHighlightNode,
  LinkNode,
  TableNode,
  TableRowNode,
  TableCellNode,
  HorizontalRuleNode,
  ImageNode,
  TaskNode,
  VerbatimNode,
];
