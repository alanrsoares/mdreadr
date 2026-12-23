import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useResizable } from "@astryxdesign/core/Resizable";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { VStack } from "@astryxdesign/core/VStack";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { registerAppCommand } from "../appCommands.ts";
import { AppLogo } from "../components/AppLogo.tsx";
import { McpSettingsDialog } from "../components/McpSettingsDialog.tsx";
import { formatDisplayPath, pathFileName } from "../components/path-display.ts";
import { ReaderDropHint } from "../components/ReaderDropHint.tsx";
import { RecentsSidebar } from "../components/RecentsSidebar.tsx";
import { RecentsSidebarProvider, useRecentsSidebar } from "../components/RecentsSidebarContext.tsx";
import { WindowBar } from "../components/WindowBar.tsx";
import { beginReaderTiming } from "../performance.ts";
import { createTreatyReaderApi } from "../session/reader-api.ts";
import { useDocumentTabs } from "../session/useReaderSession.ts";
import { PaperStack } from "../ui/layout.tsx";
import { ReaderTab, type ReaderTabHandle } from "./ReaderTab.tsx";
import { UnsavedReaderTab } from "./UnsavedReaderTab.tsx";

const readerApi = createTreatyReaderApi();

const UNSAVED_TAB_ID = "__unsaved__";

function ReaderPageContent() {
  const { isCollapsed: isSidebarHidden } = useRecentsSidebar();
  const notesSidebar = useResizable({
    defaultSize: 280,
    minSize: 220,
    maxSize: 480,
    collapsible: true,
    autoSaveId: "mdreadr-notes-sidebar",
  });

  const [isMcpSettingsOpen, setIsMcpSettingsOpen] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");
  // Content read client-side from a drag-drop the webview can't resolve a path
  // for (Electrobun's WKWebView, unlike Electron, never exposes File.path).
  // Held locally, as its own client-only tab, until Save As succeeds.
  const [unsavedDrop, setUnsavedDrop] = useState<{
    name: string;
    content: string;
    key: number;
  } | null>(null);
  const [isUnsavedActive, setIsUnsavedActive] = useState(false);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [isDiscardDialogOpen, setIsDiscardDialogOpen] = useState(false);
  const [discardTargetLabel, setDiscardTargetLabel] = useState("");
  const pendingActionRef = useRef<(() => void) | null>(null);
  const tabRefs = useRef<Record<string, { current: ReaderTabHandle | null }>>({});
  const hasUserCollapsedNotesRef = useRef(false);
  const unsavedDropSeqRef = useRef(0);

  const tabs = useDocumentTabs(readerApi, {
    onNotesLoaded: () => setLiveMessage("Notes loaded"),
    onSaved: () => {
      setUnsavedDrop(null);
      setIsUnsavedActive(false);
    },
  });
  // `useDocumentTabs` returns a view-model object, so its wrapper functions
  // naturally have a new identity on every query update. Keep event props
  // stable: otherwise every parked ReaderTab re-renders on an unrelated tab
  // activation just because a callback prop changed.
  const tabsRef = useRef(tabs);
  const dirtyIdsRef = useRef(dirtyIds);
  const unsavedDropRef = useRef(unsavedDrop);

  // Event handlers must observe values from the last committed render. Writing
  // refs during render could expose work React later abandons in concurrent mode.
  useLayoutEffect(() => {
    tabsRef.current = tabs;
    dirtyIdsRef.current = dirtyIds;
    unsavedDropRef.current = unsavedDrop;
  }, [tabs, dirtyIds, unsavedDrop]);

  const tabRefFor = useCallback((id: string) => {
    const existing = tabRefs.current[id];
    if (existing) return existing;
    const created = { current: null };
    tabRefs.current[id] = created;
    return created;
  }, []);

  // Auto-collapse the notes sidebar on narrow viewports (<= 1024px). Evaluated on
  // mount as well as on breakpoint crossings, and never re-expands a sidebar the
  // user collapsed on purpose (which would fight useResizable's autoSaveId).
  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 1024px)");
    if (mediaQuery.matches) notesSidebar.collapse();

    const handleBreakpointChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        notesSidebar.collapse();
      } else if (!hasUserCollapsedNotesRef.current) {
        notesSidebar.expand();
      }
    };

    mediaQuery.addEventListener("change", handleBreakpointChange);
    return () => mediaQuery.removeEventListener("change", handleBreakpointChange);
  }, [notesSidebar.collapse, notesSidebar.expand]);

  const effectiveActiveId = isUnsavedActive && unsavedDrop ? UNSAVED_TAB_ID : tabs.activeId;
  const activeDocumentPath = isUnsavedActive ? undefined : tabs.activeDocument?.path;

  const handleDirtyChange = useCallback((id: string, dirty: boolean) => {
    setDirtyIds((prev) => {
      if (prev.has(id) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const handleOpenPath = useCallback((path: string) => {
    setIsUnsavedActive(false);
    tabsRef.current.open(path);
  }, []);

  const handleDropUnsaved = useCallback((name: string, content: string) => {
    const replace = () => {
      unsavedDropSeqRef.current += 1;
      setUnsavedDrop({ name, content, key: unsavedDropSeqRef.current });
      setIsUnsavedActive(true);
    };

    const currentUnsavedDrop = unsavedDropRef.current;
    if (currentUnsavedDrop && dirtyIdsRef.current.has(UNSAVED_TAB_ID)) {
      pendingActionRef.current = replace;
      setDiscardTargetLabel(currentUnsavedDrop.name);
      setIsDiscardDialogOpen(true);
      return;
    }

    replace();
  }, []);

  const handleActivateTab = useCallback((id: string) => {
    if (id === UNSAVED_TAB_ID) {
      setIsUnsavedActive(true);
      return;
    }
    setIsUnsavedActive(false);
    beginReaderTiming(`tab:${id}`, "tab activation", { tabId: id });
    tabsRef.current.activateTab(id);
  }, []);

  const handleRequestCloseTab = useCallback(
    (id: string) => {
      if (id === UNSAVED_TAB_ID) {
        const close = () => {
          setUnsavedDrop(null);
          setIsUnsavedActive(false);
          handleDirtyChange(UNSAVED_TAB_ID, false);
        };
        if (dirtyIdsRef.current.has(UNSAVED_TAB_ID)) {
          pendingActionRef.current = close;
          setDiscardTargetLabel(unsavedDropRef.current?.name ?? "This document");
          setIsDiscardDialogOpen(true);
          return;
        }
        close();
        return;
      }

      if (dirtyIdsRef.current.has(id)) {
        pendingActionRef.current = () => {
          tabRefs.current[id]?.current?.discardDraft();
          tabsRef.current.closeTab(id);
        };
        const path = tabsRef.current.tabs.find((tab) => tab.id === id)?.document.path;
        setDiscardTargetLabel(path ? pathFileName(path) : "This document");
        setIsDiscardDialogOpen(true);
        return;
      }

      tabsRef.current.closeTab(id);
    },
    [handleDirtyChange],
  );

  const toggleNotesSidebar = useCallback(() => {
    hasUserCollapsedNotesRef.current = !notesSidebar.isCollapsed;
    if (notesSidebar.isCollapsed) notesSidebar.expand();
    else notesSidebar.collapse();
  }, [notesSidebar.isCollapsed, notesSidebar.collapse, notesSidebar.expand]);

  // The application menu's File and View items land here. Cmd+O and Cmd+W are
  // already bound below; the menu gives them a name the reader can find.
  useEffect(() => {
    const cleanups = [
      registerAppCommand("open-document", () => tabsRef.current.pick()),
      registerAppCommand("close-tab", () => {
        if (effectiveActiveId) handleRequestCloseTab(effectiveActiveId);
      }),
      registerAppCommand("toggle-notes-sidebar", toggleNotesSidebar),
    ];
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [effectiveActiveId, handleRequestCloseTab, toggleNotesSidebar]);

  const handleLoadNotes = useCallback(() => tabsRef.current.load(), []);

  const handleSaveAs = useCallback(
    (content: string) => {
      if (!unsavedDrop) return;
      tabs.saveDropped({ name: unsavedDrop.name, content });
    },
    [unsavedDrop, tabs],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (key !== "o" && key !== "w") return;

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input, textarea, select, [contenteditable='true']"))
      ) {
        return;
      }

      if (key === "o") {
        event.preventDefault();
        tabs.pick();
        return;
      }

      // Cmd+W closes the active tab through the same guard as the close
      // control, so a dirty draft still gets the discard dialog.
      if (!effectiveActiveId) return;
      event.preventDefault();
      handleRequestCloseTab(effectiveActiveId);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tabs, effectiveActiveId, handleRequestCloseTab]);

  useEffect(() => {
    readerApi.log("ReaderPage mounted");

    const handleOpenDocument = () => {
      readerApi.log("mdreadr:open-document received, invalidating queries...");
      tabs.refresh();
    };

    window.addEventListener("mdreadr:open-document", handleOpenDocument);
    return () => window.removeEventListener("mdreadr:open-document", handleOpenDocument);
  }, [tabs]);

  const tabStripEntries = [
    ...tabs.tabs.map((tab) => ({
      id: tab.id,
      label: pathFileName(tab.document.path),
      location: formatDisplayPath(tab.document.path, tabs.homeDirectory),
    })),
    ...(unsavedDrop
      ? [{ id: UNSAVED_TAB_ID, label: unsavedDrop.name, location: "Not saved yet" }]
      : []),
  ];

  // With nothing open the centred CTA is the only primary action, and the
  // controls that act on a document have nothing to act on.
  const isEmpty = tabStripEntries.length === 0;

  return (
    <AppShell
      contentPadding={0}
      hiddenRegions={isSidebarHidden ? ["sideNav"] : []}
      mobileNav={{ hasToggle: false, breakpoint: "sm" }}
      topNav={
        <WindowBar
          tabs={{
            tabs: tabStripEntries,
            activeId: effectiveActiveId,
            dirtyIds,
            onActivate: handleActivateTab,
            onRequestClose: handleRequestCloseTab,
          }}
          isOpening={tabs.isOpening}
          onOpen={tabs.pick}
          isNotesHidden={notesSidebar.isCollapsed}
          onToggleNotes={toggleNotesSidebar}
          onOpenMcpSettings={() => setIsMcpSettingsOpen(true)}
        />
      }
      sideNav={
        <RecentsSidebar
          paths={tabs.recents}
          selectedPath={activeDocumentPath}
          openingPath={tabs.openingPath}
          homeDirectory={tabs.homeDirectory}
          onOpen={handleOpenPath}
          onForget={tabs.forgetRecent}
        />
      }
    >
      <VisuallyHidden as="div" aria-live="polite">
        {liveMessage}
      </VisuallyHidden>

      {isEmpty ? (
        <EmptyState
          className="reader-empty-enter h-full justify-center"
          icon={<AppLogo size={112} />}
          title="No document open"
          actions={
            <VStack gap={3} hAlign="center">
              <Button
                label="Open…"
                variant="primary"
                isLoading={tabs.isOpening}
                onClick={tabs.pick}
              />

              <ReaderDropHint />
            </VStack>
          }
        />
      ) : (
        <PaperStack $hasCorner={!isSidebarHidden}>
          {tabs.tabs.map((tab) => (
            <div key={tab.id} className="h-full" hidden={effectiveActiveId !== tab.id}>
              <ReaderTab
                ref={tabRefFor(tab.id)}
                readerApi={readerApi}
                tabId={tab.id}
                isActive={effectiveActiveId === tab.id}
                notesSidebar={notesSidebar}
                onOpenPath={handleOpenPath}
                onDropUnsaved={handleDropUnsaved}
                onDirtyChange={handleDirtyChange}
                onAnnounce={setLiveMessage}
                onLoadNotes={handleLoadNotes}
                isLoadingNotes={tabs.isLoadingNotes}
              />
            </div>
          ))}

          {unsavedDrop ? (
            <div className="h-full" hidden={effectiveActiveId !== UNSAVED_TAB_ID}>
              <UnsavedReaderTab
                key={unsavedDrop.key}
                name={unsavedDrop.name}
                content={unsavedDrop.content}
                notesSidebar={notesSidebar}
                isActive={effectiveActiveId === UNSAVED_TAB_ID}
                isSaving={tabs.isSavingDropped}
                onOpenPath={handleOpenPath}
                onDropUnsaved={handleDropUnsaved}
                onDirtyChange={handleDirtyChange}
                onSaveAs={handleSaveAs}
              />
            </div>
          ) : null}
        </PaperStack>
      )}

      <AlertDialog
        isOpen={isDiscardDialogOpen}
        onOpenChange={(open) => {
          setIsDiscardDialogOpen(open);
          if (!open) {
            pendingActionRef.current = null;
          }
        }}
        title="Discard draft?"
        description={`${discardTargetLabel} has unsaved changes. Discarding cannot be undone.`}
        cancelLabel="Keep editing"
        actionLabel="Discard"
        onAction={() => {
          setIsDiscardDialogOpen(false);
          const pending = pendingActionRef.current;
          pendingActionRef.current = null;
          pending?.();
        }}
      />

      <McpSettingsDialog isOpen={isMcpSettingsOpen} onOpenChange={setIsMcpSettingsOpen} />
    </AppShell>
  );
}

export const ReaderPage = () => (
  <RecentsSidebarProvider>
    <ReaderPageContent />
  </RecentsSidebarProvider>
);
