import { Icon } from "@astryxdesign/core/Icon";
import { Layout, LayoutContent, LayoutPanel } from "@astryxdesign/core/Layout";
import { type ResizableRegion, ResizeHandle } from "@astryxdesign/core/Resizable";
import { Stack } from "@astryxdesign/core/Stack";
import type { ReactNode, RefObject } from "react";
import type { FileDropHandlers } from "../hooks/useFileDrop.ts";
import { DownloadIcon } from "../icons.tsx";
import { ReaderContent } from "../ui/layout.tsx";

type ReaderTabShellProps = {
  notesSidebar: ResizableRegion;
  /** Left column: table of contents, or its stand-in. */
  outline: ReactNode;
  /** Centre column, rendered inside the sheet's width constraint. */
  children: ReactNode;
  /** Right column: notes and suggestions, or their stand-in. */
  notes: ReactNode;
  mainRef: RefObject<HTMLDivElement | null>;
  drop: FileDropHandlers;
  isDragOver: boolean;
};

/**
 * The three-column reader frame: outline, document well, notes. Owned here so
 * ReaderTab and UnsavedReaderTab can't drift apart on layout or drop handling.
 *
 * Responsive contract:
 *   > 1024px  outline 200 | document well | notes (resizable, default 280)
 *   <= 1024px notes collapse (ReaderPage drives it off a media query)
 *   the outline goes when it would leave the text less than about 24rem
 */
export const ReaderTabShell = ({
  notesSidebar,
  outline,
  children,
  notes,
  mainRef,
  drop,
  isDragOver,
}: ReaderTabShellProps) => (
  <Layout
    height="fill"
    className="@container"
    start={
      <LayoutPanel
        width={200}
        padding={0}
        label="Table of contents"
        // On the paper, not beside it: the outline is part of the Document.
        className={
          notesSidebar.isCollapsed
            ? "bg-(--reader-paper-bg) @max-[40rem]:hidden"
            : "bg-(--reader-paper-bg) @max-[58rem]:hidden"
        }
      >
        {outline}
      </LayoutPanel>
    }
    content={
      <LayoutContent
        ref={mainRef}
        padding={0}
        label="Document"
        className="relative h-full overscroll-none bg-(--reader-paper-bg)"
        {...drop}
      >
        <div
          aria-hidden
          className="reader-main-drop-overlay"
          data-active={isDragOver ? "true" : "false"}
        >
          <Stack gap={2} vAlign="center" hAlign="center" className="reader-drop-overlay-content">
            <Icon icon={DownloadIcon} size="lg" />
            Drop to open
          </Stack>
        </div>
        <ReaderContent>{children}</ReaderContent>
      </LayoutContent>
    }
    end={
      <>
        <ResizeHandle
          resizable={notesSidebar.props}
          isReversed
          hasDivider
          label="Resize notes sidebar"
        />
        <LayoutPanel
          resizable={notesSidebar.props}
          padding={0}
          label="Notes"
          className="bg-(--color-background-body)"
        >
          {notes}
        </LayoutPanel>
      </>
    }
  />
);
