import { Button } from "@astryxdesign/core/Button";
import type { ResizableRegion } from "@astryxdesign/core/Resizable";
import type { BlockAnchor, Suggestion } from "@mdreadr/domain";
import {
  applyBlockEdit,
  applySubBlockEdit,
  applySuggestion,
  documentKindForPath,
} from "@mdreadr/domain";
import { err, ok } from "@onrails/result";
import { useContainer, useSelect, useStoreValues } from "@re-reduced/react";
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import { DocumentView } from "../components/DocumentView.tsx";
import { FindBar } from "../components/FindBar.tsx";
import { pathFileName } from "../components/path-display.ts";
import { ReviewPanel } from "../components/ReviewPanel.tsx";
import { TocSidebar } from "../components/TocSidebar.tsx";
import { useDocumentSurface } from "../hooks/useDocumentSurface.ts";
import { useLiveDocumentUpdates } from "../hooks/useLiveDocumentUpdates.ts";
import { useMutationToast } from "../hooks/useMutationToast.tsx";
import { useOpeningPlace } from "../hooks/useOpeningPlace.ts";
import { flashAnchor, focusBlock, scrollToAnchor } from "../markdown/anchors.ts";
import { beginReaderTiming, completeReaderTiming } from "../performance.ts";
import { emptyDraft, isDirty } from "../session/document-draft.ts";
import type { ApplyInlineEdit } from "../session/inline-edit.ts";
import { ApplyInlineEditProvider } from "../session/inline-edit-context.tsx";
import type { ReaderApi } from "../session/reader-api.ts";
import { useReaderSession } from "../session/useReaderSession.ts";
import { ReaderTabShell } from "./ReaderTabShell.tsx";
import { readerPageContainer } from "./reader-page-container.ts";

type NotesSidebar = ResizableRegion;

export type ReaderTabHandle = { discardDraft: () => void };

type ReaderTabProps = {
  readerApi: ReaderApi;
  tabId: string;
  isActive: boolean;
  notesSidebar: NotesSidebar;
  onOpenPath: (path: string) => void;
  onDirtyChange: (tabId: string, dirty: boolean) => void;
  onAnnounce: (message: string) => void;
  onShowNotes: () => void;
  onLoadNotes: () => Promise<void>;
  isLoadingNotes: boolean;
};

const ReaderTabInner = forwardRef<ReaderTabHandle, ReaderTabProps>(function ReaderTab(
  {
    readerApi,
    tabId,
    isActive,
    notesSidebar,
    onOpenPath,
    onDirtyChange,
    onAnnounce,
    onShowNotes,
    onLoadNotes,
    isLoadingNotes,
  },
  ref,
) {
  const { showError, showDiskChange } = useMutationToast();
  const store = useContainer(readerPageContainer);
  const { pendingAnchor, documentViewMode } = useStoreValues(store);

  const reader = useReaderSession(readerApi, tabId, isActive, {
    onNoteCreated: () => {
      store.actions.pendingAnchorChanged(null);
      onAnnounce("Note added");
    },
    onReplyAdded: () => {
      onAnnounce("Reply added");
    },
    onStatusChanged: (status) => {
      onAnnounce(`Note marked ${status ?? "updated"}`);
    },
    onNoteDeleted: () => {
      onAnnounce("Note deleted");
    },
    onNotesSaved: () => {
      onAnnounce("Notes saved");
    },
    onDocumentSaved: (savedText) => {
      store.actions.draftMarkedSaved(savedText);
      onAnnounce("Document saved");
    },
  });

  useImperativeHandle(ref, () => ({ discardDraft: () => store.actions.draftDiscarded() }), [store]);

  const content = reader.session.data?.documentContent ?? "";
  const documentPath = reader.session.data?.document?.path;
  // A single Draft belongs to one Document. Selecting the draft for this tab
  // prevents an edit in the active Document from waking every parked tab.
  const draft = useSelect(store, (state) =>
    state.draft.value.path === documentPath ? state.draft.value : emptyDraft,
  );
  const kind = documentPath ? documentKindForPath(documentPath) : "markdown";
  const dirty = isDirty(draft, documentPath);
  const editorValue = (draft.path === documentPath ? draft.text : null) ?? content;

  useEffect(() => {
    onDirtyChange(tabId, dirty);
  }, [tabId, dirty, onDirtyChange]);

  useEffect(() => {
    if (!isActive || !documentPath) return;
    const frame = requestAnimationFrame(() => {
      completeReaderTiming(`tab:${tabId}`, {
        documentBytes: content.length,
        documentPath,
      });
      completeReaderTiming(`inline-edit:${tabId}`, {
        documentBytes: editorValue.length,
        documentPath,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isActive, tabId, documentPath, content.length, editorValue]);

  const onEditorChange = useCallback(
    (text: string) => {
      if (!documentPath) return;
      store.actions.draftEdited({ path: documentPath, text, savedContent: content });
    },
    [documentPath, content, store],
  );

  // What this Tab last wrote, so its own write is not taken for someone else's.
  const ownWriteRef = useRef<string | null>(null);
  const saveDraft = useCallback(async () => {
    if (!documentPath || draft.path !== documentPath || draft.text === null) return;
    ownWriteRef.current = draft.text;
    await reader.saveDocument(documentPath, draft.text);
  }, [documentPath, draft, reader]);

  const saveIfDirty = useCallback(() => {
    if (dirty) void saveDraft();
  }, [dirty, saveDraft]);

  const surface = useDocumentSurface({
    isActive,
    kind,
    text: editorValue,
    viewMode: documentViewMode,
    onViewModeChange: store.actions.documentViewModeChanged,
    onSave: saveIfDirty,
  });

  const isReading = isActive && kind === "markdown" && documentViewMode === "preview";
  useOpeningPlace({ isReading, documentPath, content, rootRef: surface.mainRef });

  // The notice stays up while there is still a Draft to lose, and no longer.
  const dismissDiskChangeRef = useRef<(() => void) | null>(null);
  const prevContentRef = useRef(content);
  useEffect(() => {
    if (prevContentRef.current === content) return;
    prevContentRef.current = content;
    if (!dirty || !documentPath || content === ownWriteRef.current) return;
    dismissDiskChangeRef.current = showDiskChange(pathFileName(documentPath), () =>
      store.actions.draftDiscarded(),
    );
  }, [content, dirty, documentPath, showDiskChange, store]);
  useEffect(() => {
    if (!dirty) return;
    return () => {
      dismissDiskChangeRef.current?.();
      dismissDiskChangeRef.current = null;
    };
  }, [dirty]);

  // Keeps the reading position and flashes the blocks an agent (or any other
  // writer) just changed on disk; the reload itself comes from the file watcher
  // in `documentSession`.
  useLiveDocumentUpdates(content, surface.mainRef, isActive && documentViewMode === "preview");

  const notes = reader.notes.data ?? [];
  const suggestions = reader.suggestions.data ?? [];
  const onScrollToAnchor = useCallback(
    (blockId: string) => {
      const jump = () => {
        if (!scrollToAnchor(blockId)) {
          showError("Jump to note", "Could not find that block in the document.");
        }
      };

      if (documentViewMode !== "preview") {
        // Raw action, not the handoff: this jump supplies its own destination.
        store.actions.documentViewModeChanged("preview");
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(jump);
        });
        return;
      }

      jump();
    },
    [documentViewMode, showError, store],
  );

  const onAcceptSuggestion = useCallback(
    async (suggestion: Suggestion) => {
      if (!documentPath) return;
      const spliced = applySuggestion(editorValue, suggestion.anchor, suggestion.replacementText);
      if (spliced === undefined) {
        showError("Accept suggestion", "Could not locate that text in the document anymore.");
        return;
      }
      store.actions.draftEdited({ path: documentPath, text: spliced, savedContent: content });
      await reader.setSuggestionStatus(suggestion.id, "accepted");
    },
    [documentPath, editorValue, content, reader, showError, store],
  );

  const onRejectSuggestion = useCallback(
    async (suggestion: Suggestion) => {
      await reader.setSuggestionStatus(suggestion.id, "rejected");
    },
    [reader],
  );

  const applyInlineEdit = useCallback<ApplyInlineEdit>(
    (anchor, newMarkdown, target) => {
      if (!documentPath) return err({ _tag: "NoDocument" });
      const updated = target
        ? applySubBlockEdit(editorValue, anchor, target, newMarkdown)
        : applyBlockEdit(editorValue, anchor, newMarkdown);
      if (updated === undefined) {
        showError("Edit block", "Could not locate that block in the document.");
        return err({ _tag: "BlockNotFound" });
      }
      beginReaderTiming(`inline-edit:${tabId}`, "inline edit apply", {
        tabId,
        anchorKind: anchor.kind,
      });
      store.actions.draftEdited({ path: documentPath, text: updated, savedContent: content });
      // The flash is MarkdownView's: the edited block comes back with a new
      // content-derived id, so only it can still find the block by position.
      onAnnounce(`Updated ${anchor.label ?? anchor.kind} in draft`);
      return ok(undefined);
    },
    [documentPath, editorValue, content, showError, store, onAnnounce, tabId],
  );

  const onPinBlock = useCallback(
    (anchor: BlockAnchor) => {
      store.actions.pendingAnchorChanged(anchor);
      // The note is written in the column, so a hidden column would swallow it.
      onShowNotes();
      flashAnchor(anchor.blockId, "reader-block-pin-flash");
      onAnnounce(`Anchoring a note to ${anchor.label ?? anchor.kind}`);
    },
    [store, onAnnounce, onShowNotes],
  );

  return (
    <ReaderTabShell
      notesSidebar={notesSidebar}
      mainRef={surface.mainRef}
      outline={<TocSidebar {...surface.outline} documentKey={documentPath} />}
      notes={
        <ReviewPanel
          notes={notes}
          suggestions={suggestions}
          pendingAnchor={pendingAnchor}
          isSaving={reader.isSaving}
          isLoadingNotes={isLoadingNotes}
          isCreatingNote={reader.isCreatingNote}
          onCreateNote={async (input) => {
            await reader.createNote(input);
          }}
          onCancelNote={() => {
            store.actions.pendingAnchorChanged(null);
            if (pendingAnchor) focusBlock(pendingAnchor.blockId);
          }}
          onAddReply={async (noteId, body) => {
            await reader.addReply(noteId, body);
          }}
          onUpdateStatus={async (noteId, status) => {
            await reader.setStatus(noteId, status);
          }}
          onDeleteNote={async (noteId) => {
            await reader.deleteNote(noteId);
          }}
          onAcceptSuggestion={onAcceptSuggestion}
          onRejectSuggestion={onRejectSuggestion}
          onSaveNotes={async () => {
            await reader.save();
          }}
          onLoadNotes={onLoadNotes}
          onScrollToAnchor={onScrollToAnchor}
        />
      }
    >
      <ApplyInlineEditProvider apply={applyInlineEdit}>
        <DocumentView
          key={tabId}
          content={editorValue}
          savedContent={content}
          documentPath={documentPath}
          kind={kind}
          notes={notes}
          isActive={isActive}
          viewMode={documentViewMode}
          onPinBlock={onPinBlock}
          onOpenDocument={onOpenPath}
          editorValue={editorValue}
          onEditorChange={onEditorChange}
          {...surface.view}
          findBar={surface.find.isOpen ? <FindBar find={surface.find} /> : undefined}
          chromeEnd={
            kind === "source" || documentViewMode !== "preview" || dirty ? (
              <Button
                label="Save"
                variant="primary"
                size="sm"
                isDisabled={!dirty}
                isLoading={reader.isSavingDocument}
                onClick={() => {
                  void saveDraft();
                }}
              />
            ) : undefined
          }
        />
      </ApplyInlineEditProvider>
    </ReaderTabShell>
  );
});

/** Parked tabs retain their editor/scroll state, but need not reconcile their
 * complete markdown trees whenever ReaderPage's shell state changes. */
export const ReaderTab = memo(ReaderTabInner);
