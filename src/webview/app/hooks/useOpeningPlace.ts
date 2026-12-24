import { type RefObject, useEffect, useRef } from "react";
import { scrollToHeadingSlug } from "../markdown/anchors.ts";
import { takeFragment } from "../session/pending-fragment.ts";
import { foldY } from "../session/reader-geometry.ts";
import {
  type ReadingPlace,
  readingPlaceOf,
  rememberReadingPlace,
} from "../session/reading-places.ts";

/** Frames to keep looking for the block while a long Document paints. */
const SCROLL_ATTEMPTS = 30;

/** Long enough that a scroll is over: reading the place measures every block. */
const SETTLED_MS = 200;

const blocksIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>("[data-block-id]"));

/** The last block that starts at or above the fold. */
function placeAtFold(root: HTMLElement): ReadingPlace | null {
  const fold = foldY(root);
  const block = blocksIn(root).findLast((element) => element.getBoundingClientRect().top <= fold);
  const blockId = block?.dataset.blockId;
  return block && blockId
    ? { blockId, offset: Math.round(fold - block.getBoundingClientRect().top) }
    : null;
}

function scrollToPlace(root: HTMLElement, { blockId, offset }: ReadingPlace): boolean {
  const block = blocksIn(root).find((element) => element.dataset.blockId === blockId);
  if (!block) return false;
  root.scrollTop += block.getBoundingClientRect().top - foldY(root) + offset;
  return true;
}

type OpeningPlaceInput = {
  /** In front and in Preview: the only mode with blocks to stop at. */
  isReading: boolean;
  documentPath: string | undefined;
  content: string;
  rootRef: RefObject<HTMLElement | null>;
};

/**
 * Where a Document opens: at the heading its link named (`docs/SPEC.md#anchors`),
 * and otherwise where the reader stopped the last time.
 *
 * Both wait here because the block only exists once the Document has rendered.
 */
export function useOpeningPlace({
  isReading,
  documentPath,
  content,
  rootRef,
}: OpeningPlaceInput): void {
  const isOpenedRef = useRef(false);

  useEffect(() => {
    if (!isReading || !documentPath || !content) return;
    const fragment = takeFragment(documentPath);
    const place = isOpenedRef.current ? undefined : readingPlaceOf(documentPath);
    if (!fragment && !place) {
      isOpenedRef.current = true;
      return;
    }

    const jump = (): boolean => {
      if (fragment) return scrollToHeadingSlug(fragment);
      const root = rootRef.current;
      return !root || !place || scrollToPlace(root, place);
    };

    let attempt = 0;
    let frame = requestAnimationFrame(function tryJump() {
      attempt += 1;
      const isThere = jump();
      // A long Document paints its blocks over several frames; give up rather
      // than spin, and leave the reader at the top of a Document that simply
      // has no such block any more.
      if (!isThere && attempt < SCROLL_ATTEMPTS) {
        frame = requestAnimationFrame(tryJump);
        return;
      }
      isOpenedRef.current = true;
      // Once more: diagrams, math and images above find their size a frame
      // late. Not for a fragment, whose scroll is animated.
      if (isThere && !fragment) frame = requestAnimationFrame(jump);
    });
    return () => cancelAnimationFrame(frame);
  }, [isReading, documentPath, content, rootRef]);

  useEffect(() => {
    const root = rootRef.current;
    if (!isReading || !documentPath || !root) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        rememberReadingPlace(documentPath, root.scrollTop === 0 ? null : placeAtFold(root));
      }, SETTLED_MS);
    };

    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      root.removeEventListener("scroll", onScroll);
    };
  }, [isReading, documentPath, rootRef]);
}
