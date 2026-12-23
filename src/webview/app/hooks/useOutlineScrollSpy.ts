import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";

export type OutlineScrollItem = {
  id: string;
};

/** Finds the element an outline item stands for. */
export type FindHeading = (item: OutlineScrollItem, index: number) => Element | null | undefined;

const findById: FindHeading = (item) => document.getElementById(item.id);

function resolveActiveId(
  items: OutlineScrollItem[],
  scrollRoot: HTMLElement | null,
  findHeading: FindHeading,
): string | undefined {
  if (items.length === 0) return undefined;

  const rootTop = scrollRoot?.getBoundingClientRect().top ?? 0;

  // Being at the end says something only once the reader has gone there: a
  // Document that fits its window, or is not drawn yet, is at both ends at once.
  const atBottom =
    scrollRoot != null
      ? scrollRoot.scrollTop > 0 &&
        scrollRoot.scrollTop + scrollRoot.clientHeight >= scrollRoot.scrollHeight - 2
      : window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;

  if (atBottom) {
    return items.at(-1)?.id;
  }

  let activeId = items[0]?.id;
  for (const [index, item] of items.entries()) {
    const element = findHeading(item, index);
    if (!element) continue;

    const top = element.getBoundingClientRect().top;
    const marginTop = Number.parseFloat(window.getComputedStyle(element).scrollMarginTop) || 0;

    if (top <= rootTop + marginTop + 1) {
      activeId = item.id;
    } else {
      break;
    }
  }

  return activeId;
}

/** Tracks the active outline item from a dedicated document scroll container. */
export function useOutlineScrollSpy(
  scrollRootRef: RefObject<HTMLElement | null>,
  items: OutlineScrollItem[],
  documentKey?: string,
  findHeading: FindHeading = findById,
): string | undefined {
  const [activeId, setActiveId] = useState<string | undefined>(items[0]?.id);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // The outline is empty until the Document loads, which is after mount: both
  // effects have to run again when it arrives or nothing ever tracks it.
  const hasItems = items.length > 0;

  useEffect(() => {
    const scrollRoot = scrollRootRef.current;
    if (!scrollRoot || !hasItems) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const nextActiveId = resolveActiveId(itemsRef.current, scrollRoot, findHeading);
      if (nextActiveId != null) {
        setActiveId((current) => (current === nextActiveId ? current : nextActiveId));
      }
    };

    const onScroll = () => {
      if (frame === 0) {
        frame = requestAnimationFrame(update);
      }
    };

    update();
    scrollRoot.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    // The text can arrive, or change height, without anybody scrolling.
    const resizes = new ResizeObserver(onScroll);
    for (const child of scrollRoot.children) resizes.observe(child);

    return () => {
      scrollRoot.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      resizes.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [scrollRootRef, hasItems, findHeading]);

  useEffect(() => {
    if (!documentKey) {
      setActiveId(undefined);
      return;
    }

    const scrollRoot = scrollRootRef.current;
    if (!scrollRoot || !hasItems) {
      setActiveId(undefined);
      return;
    }

    const nextActiveId = resolveActiveId(itemsRef.current, scrollRoot, findHeading);
    if (nextActiveId != null) {
      setActiveId(nextActiveId);
    }
  }, [documentKey, scrollRootRef, hasItems, findHeading]);

  return activeId;
}
