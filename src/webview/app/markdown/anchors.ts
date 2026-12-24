import { type BlockAnchor, indexDocument } from "@mdreadr/domain";
import { isSpecialFence } from "./pipeline.tsx";

/**
 * Every anchorable block id in `prepared`. Paragraph and code ids hash their own
 * content, so diffing this set across two revisions of a Document yields exactly
 * the blocks whose text changed — what `useLiveDocumentUpdates` flashes when a
 * file is rewritten under the reader.
 */
export const collectBlockIds = (prepared: string): Set<string> =>
  new Set(
    indexDocument(prepared)
      .blocks.filter((block) => block.kind !== "code" || !isSpecialFence(block.language))
      .map((block) => block.blockId),
  );

function flashElement(element: HTMLElement, className: string): void {
  element.classList.remove(className);
  // Force restart when re-pinning the same block.
  void element.offsetWidth;
  element.classList.add(className);
  window.setTimeout(() => {
    element.classList.remove(className);
  }, 1800);
}

/** A parked Tab is still in the page, hidden, and two Documents can hold a
 *  block of the same id: a heading's comes from its words. */
const IN_FRONT = ":not([hidden] *)";

const findBlock = (blockId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]${IN_FRONT}`);

export function flashAnchor(blockId: string, className = "reader-block-highlight"): boolean {
  const element = findBlock(blockId);
  if (!element) return false;
  flashElement(element, className);
  return true;
}

/** Every anchored block in the document, in document order. */
const blockElements = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>(`[data-block-id]${IN_FRONT}`));

/** Where a block sits in document order, or `-1`. */
export const indexOfBlock = (blockId: string): number =>
  blockElements().findIndex((element) => element.dataset.blockId === blockId);

/**
 * Focuses, and optionally flashes, the block at `index` in document order.
 *
 * Position, not id: paragraph and heading ids are derived from their own
 * content, so a block that was just edited comes back with a *different* id,
 * and anything looking for the old one silently finds nothing. Its place in the
 * document is the handle that survives the edit. Focus rather than scroll, so
 * the `j`/`k` cursor and the hover-only gutter controls stay reachable from the
 * keyboard once the editor closes.
 */
export function focusBlockAtIndex(index: number, className?: string): boolean {
  const element = blockElements()[index];
  if (!element) return false;
  focusElement(element);
  if (className) flashElement(element, className);
  return true;
}

function focusElement(element: HTMLElement): void {
  element.tabIndex = -1;
  element.focus({ preventScroll: true });
}

/** Hands the keyboard back to a block that has not changed. */
export function focusBlock(blockId: string): void {
  const element = findBlock(blockId);
  if (element) focusElement(element);
}

const TASK_BOX_SELECTOR = 'input[type="checkbox"]';

/** The box of a task the gesture landed on. */
export const taskBoxFrom = (target: EventTarget): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(TASK_BOX_SELECTOR) : null;

/**
 * Runs a change that redraws the list `box` is in, and puts focus back on the
 * box that takes its place. By position, as in `focusBlockAtIndex`: the list
 * comes back with a new id. `change` says whether it changed anything; focus
 * stays where it put it when not.
 */
export function keepTaskFocus(box: HTMLElement, change: () => boolean): void {
  const boxes = (): HTMLElement[] =>
    Array.from(
      document.querySelectorAll<HTMLElement>(`.reader-flow ${TASK_BOX_SELECTOR}${IN_FRONT}`),
    );
  const before = boxes();
  const index = before.indexOf(box);
  // The change closes an open editor, and the boxes it stood in for come back.
  // Below the editor, only the count from the end still holds.
  const editor = document.querySelector(INLINE_EDITOR_SELECTOR);
  const isBelowEditor =
    editor !== null &&
    (editor.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const place = isBelowEditor ? index - before.length : index;
  if (!change()) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => boxes().at(place)?.focus({ preventScroll: true }));
  });
}

/** Selector for the open inline block editor of the Tab in front, used by
 *  callers that need to know an edit is in progress without owning that state. */
export const INLINE_EDITOR_SELECTOR = `.reader-block-edit${IN_FRONT}`;

/**
 * Pulses the open inline editor and puts the caret back in it. Used when a
 * gesture elsewhere would have discarded an edit in progress: the editor
 * answers the click instead of the text disappearing.
 */
export function callAttentionToInlineEditor(): boolean {
  const editor = document.querySelector(INLINE_EDITOR_SELECTOR);
  if (!(editor instanceof HTMLElement)) return false;

  const className = "reader-block-edit-attention";
  editor.classList.remove(className);
  // Force restart when the same editor is nudged twice.
  void editor.offsetWidth;
  editor.classList.add(className);
  editor.addEventListener(
    "animationend",
    () => {
      editor.classList.remove(className);
    },
    { once: true },
  );

  editor.querySelector<HTMLElement>(".cm-content")?.focus({ preventScroll: true });
  editor.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return true;
}

export function scrollToAnchor(blockId: string): boolean {
  const element = findBlock(blockId);
  if (!element) return false;
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  return flashAnchor(blockId);
}

/**
 * Scrolls to the heading a `#slug` link points at. Markdown fragments are
 * GitHub-style slugs (`#hard-bans`) while the reader's own heading ids carry a
 * `heading-` prefix (`blockIdForHeading`), so both spellings are tried.
 */
export const scrollToHeadingSlug = (slug: string): boolean =>
  scrollToAnchor(`heading-${slug}`) || scrollToAnchor(slug);

export function anchorDisplayLabel(anchor: BlockAnchor): string {
  if (anchor.label?.trim()) return anchor.label.trim();
  if (anchor.headingPath?.length) return anchor.headingPath.join(" › ");
  return anchor.kind;
}
