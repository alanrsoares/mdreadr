import { Icon } from "@astryxdesign/core/Icon";
import { Stack } from "@astryxdesign/core/Stack";
import type { ReactNode } from "react";
import { useFileDrop } from "../hooks/useFileDrop.ts";
import { DownloadIcon } from "../icons.tsx";

type DropZoneProps = {
  onOpenPath: (path: string) => void;
  onDropUnsaved: (name: string, content: string) => void;
  children: ReactNode;
};

/** Everything under the window bar and beside the recents takes a dropped file,
 *  with a Document open or not. */
export const DropZone = ({ children, ...callbacks }: DropZoneProps) => {
  const { isDragOver, handlers } = useFileDrop(callbacks);

  return (
    <div className="relative h-full min-h-0" {...handlers}>
      {children}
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
    </div>
  );
};
