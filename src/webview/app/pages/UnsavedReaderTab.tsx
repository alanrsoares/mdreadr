import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import type { ResizableRegion } from "@astryxdesign/core/Resizable";
import { applyBlockEdit, applySubBlockEdit } from "@mdreadr/domain";
import { err, ok } from "@onrails/result";
import { useContainer, useStoreValues } from "@re-reduced/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DocumentView } from "../components/DocumentView.tsx";
import { FindBar } from "../components/FindBar.tsx";
import { TocSidebar } from "../components/TocSidebar.tsx";
import { useDocumentSurface } from "../hooks/useDocumentSurface.ts";
import type { ApplyInlineEdit } from "../session/inline-edit.ts";
import { ApplyInlineEditProvider } from "../session/inline-edit-context.tsx";
import { ReaderTabShell } from "./ReaderTabShell.tsx";
import { readerPageContainer } from "./reader-page-container.ts";

type UnsavedReaderTabProps = {
  tabId: string;
  name: string;
  content: string;
  notesSidebar: ResizableRegion;
  isSaving: boolean;
  isActive: boolean;
  onOpenPath: (path: string) => void;
  onDirtyChange: (tabId: string, dirty: boolean) => void;
  onSaveAs: (tabId: string, readContent: () => string) => void;
};

export function UnsavedReaderTab({
  tabId,
  name,
  content: initialContent,
  notesSidebar,
  isSaving,
  isActive,
  onOpenPath,
  onDirtyChange,
  onSaveAs,
}: UnsavedReaderTabProps) {
  const store = useContainer(readerPageContainer);
  const { documentViewMode } = useStoreValues(store);
  const [text, setText] = useState(initialContent);
  const dirty = text !== initialContent;

  const textRef = useRef(text);
  useLayoutEffect(() => {
    textRef.current = text;
  });
  const saveAs = useCallback(() => onSaveAs(tabId, () => textRef.current), [onSaveAs, tabId]);

  const surface = useDocumentSurface({
    isActive,
    kind: "markdown",
    text,
    viewMode: documentViewMode,
    onViewModeChange: store.actions.documentViewModeChanged,
    onSave: saveAs,
  });

  useEffect(() => {
    onDirtyChange(tabId, dirty);
  }, [tabId, dirty, onDirtyChange]);

  const applyInlineEdit: ApplyInlineEdit = (anchor, newMarkdown, target) => {
    const updated = target
      ? applySubBlockEdit(text, anchor, target, newMarkdown)
      : applyBlockEdit(text, anchor, newMarkdown);
    if (updated === undefined) return err({ _tag: "BlockNotFound" });
    setText(updated);
    return ok(undefined);
  };

  return (
    <ReaderTabShell
      notesSidebar={notesSidebar}
      mainRef={surface.mainRef}
      outline={<TocSidebar {...surface.outline} documentKey={tabId} />}
      notes={
        <EmptyState
          isCompact
          className="reader-empty-enter h-full justify-center"
          title={`${name} is unsaved`}
          description="Save it to add notes and suggestions."
        />
      }
    >
      <ApplyInlineEditProvider apply={applyInlineEdit}>
        <DocumentView
          content={text}
          savedContent={initialContent}
          notes={[]}
          isActive={isActive}
          viewMode={documentViewMode}
          onOpenDocument={onOpenPath}
          editorValue={text}
          onEditorChange={setText}
          {...surface.view}
          findBar={surface.find.isOpen ? <FindBar find={surface.find} /> : undefined}
          chromeEnd={
            <Button
              label="Save As…"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              onClick={saveAs}
            />
          }
        />
      </ApplyInlineEditProvider>
    </ReaderTabShell>
  );
}
