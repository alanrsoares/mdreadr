import { Button } from "@astryxdesign/core/Button";
import type { ResizableRegion } from "@astryxdesign/core/Resizable";
import type { EditorView } from "@codemirror/view";
import type { BlockAnchor, Suggestion, TocEntry } from "@mdreadr/domain";
import {
  applyBlockEdit,
  applySubBlockEdit,
  applySuggestion,
  documentKindForPath,
  extractHeadings,
} from "@mdreadr/domain";
import { err, ok } from "@onrails/result";
import { useContainer, useSelect, useStoreValues } from "@re-reduced/react";
import {
  forwardRef,
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { registerAppCommand } from "../appCommands.ts";
import { DocumentView } from "../components/DocumentView.tsx";
import { FindBar } from "../components/FindBar.tsx";
import { ReviewPanel } from "../components/ReviewPanel.tsx";
import { TocSidebar } from "../components/TocSidebar.tsx";
import { registerEditorView } from "../editorCommands.ts";
import { useDocumentFind } from "../hooks/useDocumentFind.ts";
import { useEditorOutlineSpy } from "../hooks/useEditorOutlineSpy.ts";
import { useFileDrop } from "../hooks/useFileDrop.ts";
import { useLiveDocumentUpdates } from "../hooks/useLiveDocumentUpdates.ts";
import { useMutationToast } from "../hooks/useMutationToast.ts";
import { useViewModeHandoff } from "../hooks/useViewModeHandoff.ts";
import { flashAnchor, scrollToAnchor, scrollToHeadingSlug } from "../markdown/anchors.ts";
import { beginReaderTiming, completeReaderTiming } from "../performance.ts";
import { emptyDraft, isDirty } from "../session/document-draft.ts";
import { scrollEditorToSettled } from "../session/editor-scroll.ts";
import type { ApplyInlineEdit } from "../session/inline-edit.ts";
import { ApplyInlineEditProvider } from "../session/inline-edit-context.tsx";
import { takeFragment } from "../session/pending-fragment.ts";
import type { ReaderApi } from "../session/reader-api.ts";
import { useReaderSession } from "../session/useReaderSession.ts";
import { ReaderTabShell } from "./ReaderTabShell.tsx";
import { readerPageContainer } from "./reader-page-container.ts";

/** Frames to keep looking for the linked heading while a long Document paints. */
const FRAGMENT_SCROLL_ATTEMPTS = 30;

type NotesSidebar = ResizableRegion;

export type ReaderTabHandle = { discardDraft: () => void };

type ReaderTabProps = {
  readerApi: ReaderApi;
  tabId: string;
  isActive: boolean;
  notesSidebar: NotesSidebar;
  onOpenPath: (path: string) => void;
  onDropUnsaved: (name: string, content: string) => void;
  onDirtyChange: (tabId: string, dirty: boolean) => void;
  onAnnounce: (message: string) => void;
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
    onDropUnsaved,
    onDirtyChange,
    onAnnounce,
    onLoadNotes,
    isLoadingNotes,
  },
  ref,
) {
  const { showError } = useMutationToast();
  const store = useContainer(readerPageContainer);
  const { pendingAnchor, documentViewMode, isDragOver } = useStoreValues(store);
  const readerMainRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const writeRef = useRef<HTMLDivElement>(null);
  const editorViewRef = useRef<EditorView | null>(null);

  const drop = useFileDrop({
    onOpenPath,
    onDropUnsaved,
    onDragOverChange: store.actions.dragOverChanged,
  });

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
    onDocumentSaved: () => {
      store.actions.draftMarkedSaved();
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

  const saveDraft = useCallback(async () => {
    if (!documentPath || draft.path !== documentPath || draft.text === null) return;
    await reader.saveDocument(documentPath, draft.text);
  }, [documentPath, draft, reader]);

  const find = useDocumentFind({
    isActive,
    mode: documentViewMode,
    previewRef,
    writeRef,
    rootRef: readerMainRef,
    editorViewRef,
    editorValue,
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isActive) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      find.open();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, find.open]);

  // Only the Tab in front answers the menu: a parked Tab is mounted and would
  // otherwise save or toggle a Document the reader is not looking at.
  useEffect(() => {
    if (!isActive) return;
    const cleanups = [
      registerAppCommand("save-document", () => {
        if (dirty) void saveDraft();
      }),
      registerAppCommand("find-in-document", find.open),
      registerAppCommand("toggle-view-mode", () => {
        store.actions.documentViewModeChanged(documentViewMode === "preview" ? "edit" : "preview");
      }),
    ];
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [isActive, dirty, saveDraft, documentViewMode, store, find.open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isActive) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "s") return;
      if (documentViewMode !== "edit" && !dirty) return;
      event.preventDefault();
      if (dirty) {
        void saveDraft();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, dirty, documentViewMode, saveDraft]);

  // A link that carried a `#fragment` (`[spec](docs/SPEC.md#anchors)`) opened
  // this Tab; the heading only exists once the Document has rendered, which is
  // why the scroll waits here rather than happening at the click.
  useEffect(() => {
    // Preview only: Edit mode renders no headings to scroll to, and consuming
    // the fragment there would lose it for good. It waits for the toggle.
    if (!isActive || !documentPath || !content || documentViewMode !== "preview") return;
    const fragment = takeFragment(documentPath);
    if (!fragment) return;

    let attempt = 0;
    let frame = requestAnimationFrame(function tryScroll() {
      attempt += 1;
      // A long Document paints its blocks over several frames; give up rather
      // than spin, and leave the reader at the top of a Document that simply
      // has no such heading.
      if (scrollToHeadingSlug(fragment) || attempt >= FRAGMENT_SCROLL_ATTEMPTS) return;
      frame = requestAnimationFrame(tryScroll);
    });
    return () => cancelAnimationFrame(frame);
  }, [isActive, documentPath, content, documentViewMode]);

  const prevContentRef = useRef(content);
  useEffect(() => {
    if (prevContentRef.current !== content) {
      if (dirty) {
        showError(
          "Document changed on disk",
          "Your draft is kept. Save to overwrite, or discard to reload.",
        );
      }
      prevContentRef.current = content;
    }
  }, [content, dirty, showError]);

  // Keeps the reading position and flashes the blocks an agent (or any other
  // writer) just changed on disk; the reload itself comes from the file watcher
  // in `documentSession`.
  useLiveDocumentUpdates(content, readerMainRef, isActive && documentViewMode === "preview");

  const notes = reader.notes.data ?? [];
  const suggestions = reader.suggestions.data ?? [];
  // The outline stays live in edit mode by reading the draft instead of the
  // saved content, so the column never degrades into an apology.
  // A non-markdown Document has no preview to switch back to, so it is always
  // the editor — and an image is neither.
  const isEditing = kind === "source" || (kind === "markdown" && documentViewMode === "edit");

  // Keeps the reading position across a Preview <-> Edit toggle.
  const changeViewMode = useViewModeHandoff({
    viewMode: documentViewMode,
    content: editorValue,
    rootRef: readerMainRef,
    editorViewRef,
    writeRootRef: writeRef,
    onChange: store.actions.documentViewModeChanged,
  });
  // Only markdown has headings: `# ` in a shell script or a Python file is a
  // comment, and an outline built from those is noise.
  // Write shows the Draft too, so its outline follows the Draft.
  const isDraftView = isEditing || (kind === "markdown" && documentViewMode === "write");
  // Deferred: the outline may trail the text by a frame, a keystroke may not
  // wait for the outline.
  const outlineSource = useDeferredValue(isDraftView ? editorValue : content);
  const toc = useMemo(
    () => (kind === "markdown" ? extractHeadings(outlineSource) : []),
    [kind, outlineSource],
  );

  // The DOM scroll spy inside TocSidebar has no heading elements to watch in
  // edit mode, so the active section is tracked against the editor instead.
  const editorActiveHeadingId = useEditorOutlineSpy(editorViewRef, readerMainRef, toc, isEditing);

  const onSelectHeadingInEditor = useCallback((entry: TocEntry) => {
    const view = editorViewRef.current;
    const root = readerMainRef.current;
    if (!view || !root) return;
    const lineNumber = Math.min(entry.line + 1, view.state.doc.lines);
    const line = view.state.doc.line(lineNumber);
    view.dispatch({ selection: { anchor: line.from } });
    scrollEditorToSettled(view, root, line.from);
    view.focus();
  }, []);

  // Write renders headings without the reader's anchor ids, so an outline entry
  // is found by its position among the headings.
  const findHeadingInWrite = useCallback(
    (_item: unknown, index: number) =>
      writeRef.current?.querySelectorAll("h1, h2, h3, h4, h5, h6")[index],
    [],
  );

  const onSelectHeadingInWrite = useCallback(
    (entry: TocEntry) => {
      findHeadingInWrite(entry, toc.indexOf(entry))?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
    },
    [toc, findHeadingInWrite],
  );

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
      flashAnchor(anchor.blockId, "reader-block-pin-flash");
      onAnnounce(`Anchoring a note to ${anchor.label ?? anchor.kind}`);
    },
    [store, onAnnounce],
  );

  const onEditorReady = useCallback((view: EditorView) => {
    editorViewRef.current = view;
    registerEditorView(view);
  }, []);

  return (
    <ReaderTabShell
      notesSidebar={notesSidebar}
      mainRef={readerMainRef}
      drop={drop}
      isDragOver={isDragOver}
      outline={
        <TocSidebar
          entries={toc}
          scrollRootRef={readerMainRef}
          documentKey={documentPath}
          onSelect={
            isEditing
              ? onSelectHeadingInEditor
              : documentViewMode === "write"
                ? onSelectHeadingInWrite
                : undefined
          }
          activeId={editorActiveHeadingId}
          findHeading={documentViewMode === "write" ? findHeadingInWrite : undefined}
        />
      }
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
          onViewModeChange={changeViewMode}
          onPinBlock={onPinBlock}
          onOpenDocument={onOpenPath}
          editorValue={editorValue}
          onEditorChange={onEditorChange}
          onEditorReady={onEditorReady}
          previewRef={previewRef}
          writeRef={writeRef}
          findBar={find.isOpen ? <FindBar find={find} /> : undefined}
          chromeEnd={
            isEditing || documentViewMode === "write" || dirty ? (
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
