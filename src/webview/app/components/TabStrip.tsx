import { Icon } from "@astryxdesign/core/Icon";
import tw, { cva } from "@styled-cva/react";
import type { KeyboardEvent, MouseEvent } from "react";
import { XMarkIcon } from "../icons.ts";
import { fileIcon } from "./file-icons.ts";

export type TabStripEntry = { id: string; label: string; path?: string };

type TabStripProps = {
  tabs: TabStripEntry[];
  activeId: string | null;
  dirtyIds: ReadonlySet<string>;
  onActivate: (id: string) => void;
  onRequestClose: (id: string) => void;
};

const Tab = tw.div(
  [
    "group relative flex h-full cursor-pointer items-center gap-2",
    "border-r border-(--color-border) px-3 text-xs transition-colors",
    "duration-(--duration-fast) ease-(--ease-standard) outline-none",
    "focus-visible:ring-1 focus-visible:ring-(--color-text-accent)",
    "focus-visible:ring-inset",
  ],
  {
    variants: {
      $isActive: {
        true: "bg-(--reader-paper-bg) font-medium text-(--color-text-primary)",
        false: [
          "bg-transparent text-(--color-text-secondary)",
          "hover:bg-(--color-background-muted)",
          "hover:text-(--color-text-primary)",
        ],
      },
    },
  },
);

const tabIcon = cva("shrink-0 transition-colors", {
  variants: {
    $isActive: {
      true: "text-(--color-text-accent)",
      false: "text-(--color-text-secondary) opacity-60 group-hover:opacity-100",
    },
  },
});

const CloseButton = tw.button(
  [
    "grid size-4.5 place-items-center rounded-(--radius-inner)",
    "text-(--color-text-secondary) transition-all",
    "duration-(--duration-fast) hover:bg-(--color-background-muted)",
    "hover:text-(--color-text-primary) focus:opacity-100",
  ],
  {
    variants: {
      $reveal: {
        // Takes the place of the unsaved dot, so it stays out of the way of it.
        dirty: "absolute inset-0 opacity-0 group-hover:opacity-100",
        active: "opacity-60 hover:opacity-100",
        idle: "opacity-0 group-hover:opacity-100",
      },
    },
  },
);

const closeReveal = (isDirty: boolean, isActive: boolean) => {
  if (isDirty) return "dirty";
  return isActive ? "active" : "idle";
};

export function TabStrip({ tabs, activeId, dirtyIds, onActivate, onRequestClose }: TabStripProps) {
  if (tabs.length === 0) return null;

  return (
    <div
      role="tablist"
      aria-label="Open documents"
      className="relative flex h-9 shrink-0 [scrollbar-width:none] items-stretch overflow-x-auto border-b border-(--color-border) bg-(--color-background-surface) select-none [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab, index) => {
        const isActive = tab.id === activeId;
        const isDirty = dirtyIds.has(tab.id);

        return (
          <Tab
            key={tab.id}
            role="tab"
            $isActive={isActive}
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onActivate(tab.id)}
            onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onActivate(tab.id);
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                const next = tabs[(index + 1) % tabs.length];
                if (next) onActivate(next.id);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                const prev = tabs[(index - 1 + tabs.length) % tabs.length];
                if (prev) onActivate(prev.id);
              }
            }}
          >
            {isActive ? (
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-[2px] bg-(--color-text-accent)"
              />
            ) : null}

            {isActive ? (
              <span
                aria-hidden
                className="absolute inset-x-0 -bottom-px h-px bg-(--reader-paper-bg)"
              />
            ) : null}

            <Icon
              icon={fileIcon(tab.path ?? tab.label)}
              size="sm"
              className={tabIcon({ $isActive: isActive })}
            />

            <span className="max-w-[140px] truncate leading-none sm:max-w-[200px]">
              {tab.label}
            </span>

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
                <Icon icon={XMarkIcon} size="sm" />
              </CloseButton>
            </div>
          </Tab>
        );
      })}
    </div>
  );
}
