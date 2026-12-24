import type { EditorView } from "@codemirror/view";
import type { DocumentKind, TocEntry } from "@mdreadr/domain";
import { extractHeadings } from "@mdreadr/domain";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef } from "react";
import { registerAppCommand } from "../appCommands.ts";
import type { DocumentViewMode } from "../components/DocumentViewModeSwitch.tsx";
import { scrollEditorToSettled } from "../session/editor-scroll.ts";
import { useDocumentFind } from "./useDocumentFind.ts";
import { useEditorOutlineSpy } from "./useEditorOutlineSpy.ts";
import { useViewModeHandoff } from "./useViewModeHandoff.ts";

type DocumentSurfaceInput = {
  /** Only the Tab in front answers the menu and the keyboard: a parked Tab is
   *  mounted, and would act on a Document the reader is not looking at. */
  isActive: boolean;
  kind: DocumentKind;
  /** The text on screen: the Draft when there is one. */
  text: string;
  viewMode: DocumentViewMode;
  onViewModeChange: (mode: DocumentViewMode) => void;
  onSave: () => void;
};

/**
 * What every Document on screen has, a file or not yet one: the elements it is
 * drawn in, its outline, Find, a mode switch that keeps the reading position,
 * and the menu commands and shortcuts for all of them.
 */
export function useDocumentSurface({
  isActive,
  kind,
  text,
  viewMode,
  onViewModeChange,
  onSave,
}: DocumentSurfaceInput) {
  const mainRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const writeRef = useRef<HTMLDivElement>(null);
  const editorViewRef = useRef<EditorView | null>(null);
  const onEditorReady = useCallback((view: EditorView) => {
    editorViewRef.current = view;
  }, []);

  // A non-markdown Document has no preview to switch back to, so it is always
  // the editor, and an image is neither.
  const isEditing = kind === "source" || (kind === "markdown" && viewMode === "edit");
  const isWriting = kind === "markdown" && viewMode === "write";

  const find = useDocumentFind({
    isActive,
    mode: viewMode,
    previewRef,
    writeRef,
    rootRef: mainRef,
    editorViewRef,
    editorValue: text,
  });

  const changeViewMode = useViewModeHandoff({
    viewMode,
    content: text,
    rootRef: mainRef,
    editorViewRef,
    writeRootRef: writeRef,
    onChange: onViewModeChange,
  });

  useEffect(() => {
    if (!isActive) return;
    const cleanups = [
      registerAppCommand("save-document", onSave),
      registerAppCommand("find-in-document", find.open),
      registerAppCommand("find-next", () => find.stepFromAnywhere(1)),
      registerAppCommand("find-previous", () => find.stepFromAnywhere(-1)),
      registerAppCommand("toggle-view-mode", () => {
        changeViewMode(viewMode === "preview" ? "edit" : "preview");
      }),
    ];
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [isActive, onSave, find.open, find.stepFromAnywhere, viewMode, changeViewMode]);

  // The same keys without a menu to bind them: the native one swallows them
  // before the webview sees any, and so does the bar that stands in for it.
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "g") find.stepFromAnywhere(event.shiftKey ? -1 : 1);
      else if (key === "f" && !event.shiftKey) find.open();
      else if (key === "s" && !event.shiftKey) onSave();
      else return;
      event.preventDefault();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, onSave, find.open, find.stepFromAnywhere]);

  // Deferred: the outline may trail the text by a frame, a keystroke may not
  // wait for the outline.
  const outlineSource = useDeferredValue(text);
  // Only markdown has headings: `# ` in a shell script or a Python file is a
  // comment, and an outline built from those is noise.
  const entries = useMemo(
    () => (kind === "markdown" ? extractHeadings(outlineSource) : []),
    [kind, outlineSource],
  );

  // The DOM scroll spy inside TocSidebar has no heading elements to watch in
  // Edit, so the active section is tracked against the editor instead.
  const activeId = useEditorOutlineSpy(editorViewRef, mainRef, entries, isEditing);

  const selectInEditor = useCallback((entry: TocEntry) => {
    const view = editorViewRef.current;
    const root = mainRef.current;
    if (!view || !root) return;
    const lineNumber = Math.min(entry.line + 1, view.state.doc.lines);
    const line = view.state.doc.line(lineNumber);
    view.dispatch({ selection: { anchor: line.from } });
    scrollEditorToSettled(view, root, line.from);
    view.focus();
  }, []);

  // Write renders headings without the reader's anchor ids, so an outline entry
  // is found by its position among the headings.
  const findInWrite = useCallback(
    (_item: unknown, index: number) =>
      writeRef.current?.querySelectorAll("h1, h2, h3, h4, h5, h6")[index],
    [],
  );

  const selectInWrite = useCallback(
    (entry: TocEntry) => {
      findInWrite(entry, entries.indexOf(entry))?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
    },
    [entries, findInWrite],
  );

  const onSelect = isEditing ? selectInEditor : isWriting ? selectInWrite : undefined;

  return {
    mainRef,
    find,
    /** For `TocSidebar`. */
    outline: {
      entries,
      scrollRootRef: mainRef,
      onSelect,
      activeId,
      findHeading: isWriting ? findInWrite : undefined,
    },
    /** For `DocumentView`. */
    view: { previewRef, writeRef, onEditorReady, onViewModeChange: changeViewMode },
  };
}
