import type { DragEvent as ReactDragEvent } from "react";
import { useCallback, useRef, useState } from "react";
import { useMutationToast } from "./useMutationToast.tsx";

export type FileDropHandlers = {
  onDragEnter: (event: ReactDragEvent) => void;
  onDragLeave: (event: ReactDragEvent) => void;
  onDragOver: (event: ReactDragEvent) => void;
  onDrop: (event: ReactDragEvent) => void;
};

type UseFileDropOptions = {
  onOpenPath: (path: string) => void;
  onDropUnsaved: (name: string, content: string) => void;
};

const isMarkdown = (file: File): boolean => /\.(md|markdown)$/i.test(file.name);

const hasFiles = (event: ReactDragEvent): boolean => event.dataTransfer.types.includes("Files");

/** Text dragged into a field is the field's to take. */
const isForAField = (event: ReactDragEvent): boolean =>
  !hasFiles(event) &&
  event.target instanceof HTMLElement &&
  event.target.closest("input, textarea, [contenteditable='true']") !== null;

/**
 * Markdown files dropped on the window. Drag depth is counted so nested
 * children entering and leaving don't flicker the overlay.
 */
export function useFileDrop({ onOpenPath, onDropUnsaved }: UseFileDropOptions): {
  isDragOver: boolean;
  handlers: FileDropHandlers;
} {
  const { showError } = useMutationToast();
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepthRef = useRef(0);

  const openAll = useCallback(
    async (files: File[]) => {
      const refused = files.filter((file) => !isMarkdown(file));
      if (refused.length > 0) {
        const names = refused.map((file) => `"${file.name}"`).join(", ");
        showError(
          "Open dropped file",
          `${names} ${refused.length === 1 ? "is not a markdown file" : "are not markdown files"}.`,
        );
      }

      // One at a time, so the Tabs open in the order the files were dropped.
      for (const file of files.filter(isMarkdown)) {
        // Some environments (Electron) expose the real filesystem path on drop.
        // Electrobun's WKWebView never does, so there the content is all we get.
        const { path } = file as File & { path?: string };
        if (path) {
          onOpenPath(path);
          continue;
        }
        try {
          onDropUnsaved(file.name, await file.text());
        } catch {
          showError("Open dropped file", `Could not read "${file.name}".`);
        }
      }
    },
    [onOpenPath, onDropUnsaved, showError],
  );

  const onDrop = useCallback(
    (event: ReactDragEvent) => {
      if (isForAField(event)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDragOver(false);
      // Read now: the list is empty once this event is over.
      void openAll(Array.from(event.dataTransfer.files));
    },
    [openAll],
  );

  const onDragEnter = useCallback((event: ReactDragEvent) => {
    if (isForAField(event)) return;
    event.preventDefault();
    if (!hasFiles(event)) return;
    dragDepthRef.current += 1;
    setIsDragOver(true);
  }, []);

  const onDragLeave = useCallback((event: ReactDragEvent) => {
    if (!hasFiles(event)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragOver(false);
  }, []);

  const onDragOver = useCallback((event: ReactDragEvent) => {
    if (isForAField(event)) return;
    event.preventDefault();
    if (hasFiles(event)) event.dataTransfer.dropEffect = "copy";
  }, []);

  return { isDragOver, handlers: { onDragEnter, onDragLeave, onDragOver, onDrop } };
}
