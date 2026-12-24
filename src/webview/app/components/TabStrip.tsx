import { Icon } from "@astryxdesign/core/Icon";
import tw from "@styled-cva/react";
import { type KeyboardEvent, type MouseEvent, useEffect, useRef } from "react";
import { CloseIcon } from "../icons.tsx";
import { FileGlyph } from "./FileGlyph.tsx";

export type TabStripEntry = {
  id: string;
  label: string;
  /** Where the file lives, as the reader would say it. */
  location: string;
};

export type TabStripProps = {
  tabs: TabStripEntry[];
  activeId: string | null;
  dirtyIds: ReadonlySet<string>;
  onActivate: (id: string) => void;
  onRequestClose: (id: string) => void;
};

// The active tab is a piece of the paper below it, cut out of the frame: the
// surface says which one is open, so it needs no line and no accent.
const Tab = tw.div(
  [
    "group relative flex h-7 max-w-56 min-w-24 items-center gap-1.5",
    "rounded-(--radius-inner)",
    "ps-2.5 pe-1.5 text-[0.8125rem] transition-colors",
    "duration-(--duration-fast) ease-(--ease-standard) outline-none",
    "focus-visible:ring-2 focus-visible:ring-(--color-text-accent)",
    "focus-visible:ring-inset",
  ],
  {
    variants: {
      $isActive: {
        true: "bg-(--reader-paper-bg) text-(--color-text-primary) shadow-xs",
        false: [
          "text-(--color-text-secondary)",
          "hover:bg-(--color-overlay-hover)",
          "hover:text-(--color-text-primary)",
        ],
      },
    },
  },
);

const CloseButton = tw.button(
  [
    "grid size-4.5 place-items-center rounded-[0.25rem]",
    "text-(--color-text-secondary)",
    "transition-[opacity,background-color,color]",
    "duration-(--duration-fast) hover:bg-(--color-overlay-hover)",
    "hover:text-(--color-text-primary) focus-visible:opacity-100",
    "active:bg-(--color-overlay-pressed)",
  ],
  {
    variants: {
      $reveal: {
        // Takes the place of the unsaved dot, so it stays out of the way of it.
        dirty: "absolute inset-0 opacity-0 group-hover:opacity-100",
        active: "opacity-70 hover:opacity-100",
        idle: "opacity-0 group-hover:opacity-100",
      },
    },
  },
);

const closeReveal = (isDirty: boolean, isActive: boolean) => {
  if (isDirty) return "dirty";
  return isActive ? "active" : "idle";
};

/** Where a key moves to in a strip of `count` Tabs, or `undefined` for any other key. */
const tabIndexForKey = (key: string, index: number, count: number): number | undefined => {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return undefined;
};

export function TabStrip({ tabs, activeId, dirtyIds, onActivate, onRequestClose }: TabStripProps) {
  const listRef = useRef<HTMLDivElement>(null);

  // The strip scrolls once it is full, and nothing else says which Tab is open.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a Tab opened or closed moves the others.
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Open documents"
      className="flex min-w-0 [scrollbar-width:none] items-center gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab, index) => {
        const isActive = tab.id === activeId;
        const isDirty = dirtyIds.has(tab.id);

        return (
          <Tab
            key={tab.id}
            role="tab"
            title={tab.location}
            $isActive={isActive}
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onActivate(tab.id)}
            onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onActivate(tab.id);
                return;
              }
              const nextIndex = tabIndexForKey(event.key, index, tabs.length);
              const next = nextIndex === undefined ? undefined : tabs[nextIndex];
              if (nextIndex === undefined || !next) return;
              event.preventDefault();
              onActivate(next.id);
              // Focus goes along, or the next arrow would start from here again.
              const element = listRef.current?.children[nextIndex];
              if (element instanceof HTMLElement) element.focus();
            }}
          >
            <FileGlyph path={tab.label} />

            <span className="min-w-0 flex-1 truncate">{tab.label}</span>

            <div className="relative flex size-4.5 shrink-0 items-center justify-center">
              {isDirty ? (
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-(--color-text-accent) transition-opacity duration-(--duration-fast) group-hover:opacity-0"
                />
              ) : null}

              <CloseButton
                type="button"
                $reveal={closeReveal(isDirty, isActive)}
                tabIndex={0}
                aria-label={`Close ${tab.label}`}
                onClick={(event: MouseEvent) => {
                  event.stopPropagation();
                  onRequestClose(tab.id);
                }}
                onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  event.stopPropagation();
                  onRequestClose(tab.id);
                }}
              >
                <Icon icon={CloseIcon} size="xsm" />
              </CloseButton>
            </div>
          </Tab>
        );
      })}
    </div>
  );
}
