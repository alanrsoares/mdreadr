import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { AppShell } from "@astryxdesign/core/AppShell";
import { useResizable } from "@astryxdesign/core/Resizable";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { tabAfterClosing } from "@mdreadr/domain";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { registerAppCommand } from "../appCommands.ts";
import { DropZone } from "../components/DropZone.tsx";
import { McpSettingsDialog } from "../components/McpSettingsDialog.tsx";
import { formatDisplayPath, pathFileName } from "../components/path-display.ts";
import { RecentsSidebar } from "../components/RecentsSidebar.tsx";
import { RecentsSidebarProvider, useRecentsSidebar } from "../components/RecentsSidebarContext.tsx";
import { Welcome } from "../components/Welcome.tsx";
import { WindowBar } from "../components/WindowBar.tsx";
import { beginReaderTiming } from "../performance.ts";
import { createTreatyReaderApi } from "../session/reader-api.ts";
import { useDocumentTabs } from "../session/useReaderSession.ts";
import { useShellReport } from "../session/useShellReport.ts";
import { PaperStack } from "../ui/layout.tsx";
import { ReaderTab, type ReaderTabHandle } from "./ReaderTab.tsx";
import { UnsavedReaderTab } from "./UnsavedReaderTab.tsx";

const readerApi = createTreatyReaderApi();

/** A file dropped on the window, whose path the webview cannot know (Electrobun's
 *  WKWebView, unlike Electron, never exposes File.path). Its Tab is the
 *  webview's alone until Save As gives it a file. */
type UnsavedDrop = { id: string; name: string; content: string };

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
  const [unsavedDrops, setUnsavedDrops] = useState<readonly UnsavedDrop[]>([]);
  // The server knows nothing of an unsaved Tab, so which one is in front is
  // kept here. `null` leaves it to the server's own active Tab.
  const [frontDropId, setFrontDropId] = useState<string | null>(null);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [isDiscardDialogOpen, setIsDiscardDialogOpen] = useState(false);
  const [discardTargetLabel, setDiscardTargetLabel] = useState("");
  const pendingActionRef = useRef<(() => void) | null>(null);
  const tabRefs = useRef<Record<string, { current: ReaderTabHandle | null }>>({});
  const hasUserCollapsedNotesRef = useRef(false);
  const unsavedDropSeqRef = useRef(0);
  const closedPathsRef = useRef<string[]>([]);

  const tabs = useDocumentTabs(readerApi, {
    onNotesLoaded: () => setLiveMessage("Notes loaded"),
    onSaved: (savedId, written, current) => {
      // Text typed during the write is in that Tab alone, so the Tab stays, and
      // is unsaved for as long as it differs from what was written.
      if (current !== written) {
        setUnsavedDrops((drops) =>
          drops.map((drop) => (drop.id === savedId ? { ...drop, content: written } : drop)),
        );
        return;
      }
      setUnsavedDrops((drops) => drops.filter(({ id }) => id !== savedId));
      setFrontDropId((front) => (front === savedId ? null : front));
    },
  });

  const tabStripEntries = [
    ...tabs.tabs.map((tab) => ({
      id: tab.id,
      label: pathFileName(tab.document.path),
      location: formatDisplayPath(tab.document.path, tabs.homeDirectory),
    })),
    ...unsavedDrops.map(({ id, name }) => ({ id, label: name, location: "Not saved yet" })),
  ];
  const activeId = frontDropId ?? tabs.activeId;
  // `useDocumentTabs` returns a view-model object, so its wrapper functions
  // naturally have a new identity on every query update. Keep event props
  // stable: otherwise every parked ReaderTab re-renders on an unrelated tab
  // activation just because a callback prop changed.
  const latest = useRef({ tabs, dirtyIds, tabStripEntries, activeId });

  // Event handlers must observe values from the last committed render. Writing
  // refs during render could expose work React later abandons in concurrent mode.
  useLayoutEffect(() => {
    latest.current = { tabs, dirtyIds, tabStripEntries, activeId };
  });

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

  const activeDocumentPath = frontDropId ? undefined : tabs.activeDocument?.path;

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
    setFrontDropId(null);
    latest.current.tabs.open(path);
  }, []);

  const handleDropUnsaved = useCallback((name: string, content: string) => {
    unsavedDropSeqRef.current += 1;
    const id = `__unsaved__${unsavedDropSeqRef.current}`;
    setUnsavedDrops((drops) => [...drops, { id, name, content }]);
    setFrontDropId(id);
  }, []);

  const handleActivateTab = useCallback((id: string) => {
    if (!latest.current.tabs.tabs.some((tab) => tab.id === id)) {
      setFrontDropId(id);
      return;
    }
    setFrontDropId(null);
    beginReaderTiming(`tab:${id}`, "tab activation", { tabId: id });
    latest.current.tabs.activateTab(id);
  }, []);

  const closeTab = useCallback(
    (id: string) => {
      const { tabs, tabStripEntries, activeId } = latest.current;
      const path = tabs.tabs.find((tab) => tab.id === id)?.document.path;

      // The strip runs on past the server's Tabs into the unsaved ones, so the
      // neighbour is chosen here. For two of its own the server agrees.
      if (id === activeId) {
        const next = tabAfterClosing(
          tabStripEntries.map((entry) => entry.id),
          id,
        );
        const isNextOnServer = tabs.tabs.some((tab) => tab.id === next);
        if (next && !(path && isNextOnServer)) handleActivateTab(next);
      }

      if (path) {
        closedPathsRef.current = [...closedPathsRef.current, path];
        tabRefs.current[id]?.current?.discardDraft();
        tabs.closeTab(id);
      } else {
        setUnsavedDrops((drops) => drops.filter((drop) => drop.id !== id));
        setFrontDropId((front) => (front === id ? null : front));
        handleDirtyChange(id, false);
      }
    },
    [handleActivateTab, handleDirtyChange],
  );

  const handleRequestCloseTab = useCallback(
    (id: string) => {
      if (!latest.current.dirtyIds.has(id)) {
        closeTab(id);
        return;
      }
      pendingActionRef.current = () => closeTab(id);
      const entry = latest.current.tabStripEntries.find((tab) => tab.id === id);
      setDiscardTargetLabel(entry?.label ?? "This document");
      setIsDiscardDialogOpen(true);
    },
    [closeTab],
  );

  /** Opens the last closed Document again, skipping any that is open by now. */
  const reopenClosedTab = useCallback(() => {
    const open = new Set(latest.current.tabs.tabs.map((tab) => tab.document.path));
    const closed = closedPathsRef.current;
    const index = closed.findLastIndex((path) => !open.has(path));
    closedPathsRef.current = closed.slice(0, Math.max(0, index));
    const path = closed[index];
    if (path) handleOpenPath(path);
  }, [handleOpenPath]);

  const stepTab = useCallback(
    (direction: 1 | -1) => {
      const { tabStripEntries: entries, activeId } = latest.current;
      const index = entries.findIndex((entry) => entry.id === activeId);
      const next = entries[(index + direction + entries.length) % entries.length];
      if (next && next.id !== activeId) handleActivateTab(next.id);
    },
    [handleActivateTab],
  );

  const toggleNotesSidebar = useCallback(() => {
    hasUserCollapsedNotesRef.current = !notesSidebar.isCollapsed;
    if (notesSidebar.isCollapsed) notesSidebar.expand();
    else notesSidebar.collapse();
  }, [notesSidebar.isCollapsed, notesSidebar.collapse, notesSidebar.expand]);

  const showNotes = useCallback(() => {
    if (!notesSidebar.isCollapsed) return;
    hasUserCollapsedNotesRef.current = false;
    notesSidebar.expand();
  }, [notesSidebar.isCollapsed, notesSidebar.expand]);

  // The application menu's File, View and Window items land here. Cmd+O and Cmd+W are
  // already bound below; the menu gives them a name the reader can find.
  useEffect(() => {
    const cleanups = [
      registerAppCommand("open-document", () => latest.current.tabs.pick()),
      registerAppCommand("close-tab", () => {
        if (activeId) handleRequestCloseTab(activeId);
      }),
      registerAppCommand("reopen-closed-tab", reopenClosedTab),
      registerAppCommand("next-tab", () => stepTab(1)),
      registerAppCommand("previous-tab", () => stepTab(-1)),
      registerAppCommand("toggle-notes-sidebar", toggleNotesSidebar),
    ];
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [activeId, handleRequestCloseTab, reopenClosedTab, stepTab, toggleNotesSidebar]);

  const handleLoadNotes = useCallback(() => latest.current.tabs.load(), []);

  const handleSaveAs = useCallback(
    (id: string, readContent: () => string) => {
      const drop = unsavedDrops.find((entry) => entry.id === id);
      if (!drop) return;
      latest.current.tabs.saveDropped(id, { name: drop.name, readContent });
    },
    [unsavedDrops],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Not a menu key on a Mac: the native menu has no way to name Tab.
      if (event.key === "Tab" && event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        stepTab(event.shiftKey ? -1 : 1);
        return;
      }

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
      if (!activeId) return;
      event.preventDefault();
      handleRequestCloseTab(activeId);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tabs, activeId, handleRequestCloseTab, stepTab]);

  useEffect(() => {
    readerApi.log("ReaderPage mounted");

    const handleOpenDocument = () => {
      readerApi.log("mdreadr:open-document received, invalidating queries...");
      tabs.refresh();
    };

    window.addEventListener("mdreadr:open-document", handleOpenDocument);
    return () => window.removeEventListener("mdreadr:open-document", handleOpenDocument);
  }, [tabs]);

  const frontName = tabStripEntries.find((entry) => entry.id === activeId)?.label ?? null;
  const unsavedNames = tabStripEntries
    .filter((entry) => dirtyIds.has(entry.id))
    .map((entry) => entry.label);
  useShellReport(readerApi, frontName, unsavedNames);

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
            activeId,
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
          onReveal={tabs.reveal}
          onForget={tabs.forgetRecent}
        />
      }
    >
      <VisuallyHidden as="div" aria-live="polite">
        {liveMessage}
      </VisuallyHidden>

      <DropZone onOpenPath={handleOpenPath} onDropUnsaved={handleDropUnsaved}>
        {isEmpty ? (
          !tabs.isLoadingTabs && <Welcome isOpening={tabs.isOpening} onOpen={tabs.pick} />
        ) : (
          <PaperStack $hasCorner={!isSidebarHidden}>
            {tabs.tabs.map((tab) => (
              <div key={tab.id} className="h-full" hidden={activeId !== tab.id}>
                <ReaderTab
                  ref={tabRefFor(tab.id)}
                  readerApi={readerApi}
                  tabId={tab.id}
                  isActive={activeId === tab.id}
                  notesSidebar={notesSidebar}
                  onOpenPath={handleOpenPath}
                  onDirtyChange={handleDirtyChange}
                  onAnnounce={setLiveMessage}
                  onShowNotes={showNotes}
                  onLoadNotes={handleLoadNotes}
                  isLoadingNotes={tabs.isLoadingNotes}
                />
              </div>
            ))}

            {unsavedDrops.map((drop) => (
              <div key={drop.id} className="h-full" hidden={activeId !== drop.id}>
                <UnsavedReaderTab
                  tabId={drop.id}
                  name={drop.name}
                  content={drop.content}
                  notesSidebar={notesSidebar}
                  isActive={activeId === drop.id}
                  isSaving={tabs.isSavingDropped}
                  onOpenPath={handleOpenPath}
                  onDirtyChange={handleDirtyChange}
                  onSaveAs={handleSaveAs}
                />
              </div>
            ))}
          </PaperStack>
        )}
      </DropZone>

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
