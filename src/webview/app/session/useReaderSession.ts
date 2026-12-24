import type { CreateNoteRequest, DocumentRef, Note, NoteStatus, Suggestion } from "@mdreadr/domain";
import { tabAfterClosing } from "@mdreadr/domain";
import { type UseQueryResult, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { useMutationToast } from "../hooks/useMutationToast.tsx";
import type { ReaderApi, SessionSnapshot, TabSummary, TabsResult } from "./reader-api.ts";
import {
  loadNotesFlow,
  pickDocumentFlow,
  type SaveDroppedDocumentInput,
  saveDroppedDocumentFlow,
  saveNotesFlow,
} from "./reader-flows.ts";

type AddReplyMutationInput = { noteId: string; body: string };
type SetNoteStatusMutationInput = { noteId: string; status: NoteStatus };
type SetSuggestionStatusMutationInput = { suggestionId: string; status: "accepted" | "rejected" };
type SaveDocumentMutationInput = { path: string; content: string };

export type ReaderSessionCallbacks = {
  onNoteCreated?: () => void;
  onReplyAdded?: () => void;
  onStatusChanged?: (status: NoteStatus | undefined) => void;
  onNoteDeleted?: () => void;
  onNotesSaved?: () => void;
  onDocumentSaved?: (content: string) => void;
  onSuggestionStatusChanged?: (suggestion: Suggestion) => void;
};

export type ReaderSession = {
  session: UseQueryResult<SessionSnapshot>;
  notes: UseQueryResult<Note[]>;
  suggestions: UseQueryResult<Suggestion[]>;
  createNote: (input: CreateNoteRequest) => Promise<void>;
  addReply: (noteId: string, body: string) => Promise<void>;
  setStatus: (noteId: string, status: NoteStatus) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;
  setSuggestionStatus: (suggestionId: string, status: "accepted" | "rejected") => Promise<void>;
  save: () => Promise<void>;
  saveDocument: (path: string, content: string) => Promise<void>;
  isSaving: boolean;
  isCreatingNote: boolean;
  isSavingDocument: boolean;
};

/**
 * Per-tab data: scoped by `tabId` and gated by `isActive` so an inactive,
 * keep-alive-rendered tab never fetches-and-caches the *active* tab's data
 * under its own (inactive) query key — the server always answers `getSession`
 * etc. for whichever tab is active server-side, regardless of which
 * `tabId`-scoped hook instance is asking.
 */
export function useReaderSession(
  readerApi: ReaderApi,
  tabId: string | null,
  isActive: boolean,
  callbacks: ReaderSessionCallbacks = {},
): ReaderSession {
  const queryClient = useQueryClient();
  const { showError, showSuccess } = useMutationToast();

  const session = useQuery({
    queryKey: ["session", tabId],
    queryFn: () => readerApi.getSession(),
    enabled: isActive,
  });

  const notes = useQuery({
    queryKey: ["notes", tabId],
    queryFn: () => readerApi.getNotes(),
    enabled: isActive,
  });

  const suggestions = useQuery({
    queryKey: ["suggestions", tabId],
    queryFn: () => readerApi.getSuggestions(),
    enabled: isActive,
  });

  useEffect(() => {
    if (session.isError) {
      showError("Load session", session.error);
    }
  }, [session.error, session.isError, showError]);

  useEffect(() => {
    if (notes.isError) {
      showError("Load notes", notes.error);
    }
  }, [notes.error, notes.isError, showError]);

  const invalidateNotes = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["notes"] });
  }, [queryClient]);

  const invalidateSuggestions = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["suggestions"] });
  }, [queryClient]);

  const createNoteMutation = useMutation({
    mutationFn: (input: CreateNoteRequest) => readerApi.createNote(input),
    onSuccess: () => {
      // No toast: the note is already in the column the reader wrote it in.
      invalidateNotes();
      callbacks.onNoteCreated?.();
    },
    onError: (error) => {
      showError("Add note", error);
    },
  });

  const addReplyMutation = useMutation({
    mutationFn: (input: AddReplyMutationInput) => readerApi.addReply(input.noteId, input.body),
    onSuccess: () => {
      invalidateNotes();
      callbacks.onReplyAdded?.();
    },
    onError: (error) => {
      showError("Add reply", error);
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: (input: SetNoteStatusMutationInput) =>
      readerApi.setNoteStatus(input.noteId, input.status),
    onSuccess: (note) => {
      invalidateNotes();
      callbacks.onStatusChanged?.(note?.status);
    },
    onError: (error) => {
      showError("Update note status", error);
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (noteId: string) => readerApi.deleteNote(noteId),
    onSuccess: () => {
      invalidateNotes();
      callbacks.onNoteDeleted?.();
    },
    onError: (error) => {
      showError("Delete note", error);
    },
  });

  const setSuggestionStatusMutation = useMutation({
    mutationFn: (input: SetSuggestionStatusMutationInput) =>
      readerApi.setSuggestionStatus(input.suggestionId, input.status),
    onSuccess: (suggestion) => {
      invalidateSuggestions();
      callbacks.onSuggestionStatusChanged?.(suggestion);
    },
    onError: (error) => {
      showError("Update suggestion", error);
    },
  });

  const saveNotesMutation = useMutation({
    mutationFn: () =>
      saveNotesFlow(readerApi, {
        notes: notes.data ?? [],
        document: session.data?.document ?? undefined,
      }),
    onSuccess: (outcome) => {
      if (outcome.kind !== "saved") return;
      showSuccess("Notes saved");
      callbacks.onNotesSaved?.();
    },
    onError: (error) => {
      showError("Save notes", error);
    },
  });

  const saveDocumentMutation = useMutation({
    mutationFn: (input: SaveDocumentMutationInput) =>
      readerApi.saveDocument(input.path, input.content),
    onSuccess: (_result, { content }) => {
      void queryClient.invalidateQueries({ queryKey: ["session", tabId] });
      callbacks.onDocumentSaved?.(content);
    },
    onError: (error) => {
      showError("Save document", error);
    },
  });

  return {
    session,
    notes,
    suggestions,
    createNote: async (input) => {
      await createNoteMutation.mutateAsync(input);
    },
    addReply: async (noteId, body) => {
      await addReplyMutation.mutateAsync({ noteId, body });
    },
    setStatus: async (noteId, status) => {
      await updateStatusMutation.mutateAsync({ noteId, status });
    },
    deleteNote: async (noteId) => {
      await deleteNoteMutation.mutateAsync(noteId);
    },
    setSuggestionStatus: async (suggestionId, status) => {
      await setSuggestionStatusMutation.mutateAsync({ suggestionId, status });
    },
    save: async () => {
      await saveNotesMutation.mutateAsync();
    },
    saveDocument: async (path, content) => {
      await saveDocumentMutation.mutateAsync({ path, content });
    },
    isSaving: saveNotesMutation.isPending,
    isCreatingNote: createNoteMutation.isPending,
    isSavingDocument: saveDocumentMutation.isPending,
  };
}

/** Opening, closing and activating reach the server in the order the reader did
 *  them: a Document reopened right after its close must not be closed by it. */
const TAB_SCOPE = "reader-tabs";

type SaveDroppedMutationInput = { tabId: string; input: SaveDroppedDocumentInput };

export type DocumentTabsCallbacks = {
  onOpened?: (path: string) => void;
  onNotesLoaded?: () => void;
  /** An unsaved Tab got a file: what was written, and what the Tab holds by now. */
  onSaved?: (tabId: string, written: string, current: string) => void;
};

export type DocumentTabs = {
  tabs: TabSummary[];
  /** The open Tabs are not known yet, which is not the same as there being none. */
  isLoadingTabs: boolean;
  activeId: string | null;
  activeDocument: DocumentRef | null;
  homeDirectory: string | undefined;
  /** `undefined` until they are known. */
  recents: string[] | undefined;
  forgetRecent: (path: string) => void;
  /** Shows the file in the platform's file manager. */
  reveal: (path: string) => void;
  activateTab: (id: string) => void;
  closeTab: (id: string) => void;
  open: (path: string) => void;
  pick: () => void;
  saveDropped: (tabId: string, input: SaveDroppedDocumentInput) => void;
  load: () => Promise<void>;
  refresh: () => void;
  isOpening: boolean;
  /** Path of the document currently being opened, for per-item pending affordances. */
  openingPath: string | null;
  isSavingDropped: boolean;
  isLoadingNotes: boolean;
};

/**
 * Shell-level: tab list, recents, and every action that opens-or-activates a
 * (possibly different) tab. `activeId` is server-authoritative — the client
 * never tracks its own "which tab is active" boolean.
 *
 * `activeDocument`/`homeDirectory` come from a `["session", activeId]` query
 * using the exact same key a `useReaderSession(readerApi, activeId, true)`
 * call makes for that same tab — TanStack Query dedupes by key, so this is
 * one shared cache entry, not a second fetch, letting the shell read the
 * active tab's snapshot for the TopNav heading / RecentsSidebar without
 * prop-drilling up from that tab's own component.
 */
export function useDocumentTabs(
  readerApi: ReaderApi,
  callbacks: DocumentTabsCallbacks = {},
): DocumentTabs {
  const queryClient = useQueryClient();
  const { showError, showSuccess } = useMutationToast();

  const tabsQuery = useQuery({
    queryKey: ["tabs"],
    queryFn: () => readerApi.getTabs(),
  });
  const activeId = tabsQuery.data?.activeId ?? null;

  const recentsQuery = useQuery({
    queryKey: ["recents"],
    queryFn: () => readerApi.getRecents(),
  });

  const activeSessionQuery = useQuery({
    queryKey: ["session", activeId],
    queryFn: () => readerApi.getSession(),
    enabled: activeId != null,
  });

  const invalidateTabs = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["tabs"] });
  }, [queryClient]);

  const invalidateRecents = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["recents"] });
  }, [queryClient]);

  const invalidateSession = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["session"] });
  }, [queryClient]);

  const forgetRecentMutation = useMutation({
    mutationFn: (path: string) => readerApi.forgetRecent(path),
    onSuccess: (paths) => {
      // The route hands the new list straight back, so seed it rather than
      // paying a second round trip to read what we were just told.
      queryClient.setQueryData(["recents"], paths);
    },
    onError: (error) => {
      showError("Remove from recents", error);
    },
  });

  const revealMutation = useMutation({
    mutationFn: (path: string) => readerApi.revealFile(path),
    onError: (error) => {
      showError("Show file", error);
    },
  });

  const invalidateAfterTabChange = useCallback(() => {
    invalidateTabs();
    invalidateSession();
    void queryClient.invalidateQueries({ queryKey: ["notes"] });
    void queryClient.invalidateQueries({ queryKey: ["suggestions"] });
  }, [invalidateTabs, invalidateSession, queryClient]);

  // Tab switch/close are pure in-memory work server-side. Activation deliberately
  // waits for its snapshot before moving `activeId`: setting it optimistically
  // enables the new tab's `getSession` query while the server still considers
  // the old tab active, causing an avoidable full-Document response and a
  // second render when the activate response arrives.
  const activateTabMutation = useMutation({
    // The SessionStore has one active tab. Serializing activations keeps the
    // client and server ordered when a user clicks several tabs quickly.
    scope: { id: TAB_SCOPE },
    mutationFn: (id: string) => readerApi.activateTab(id),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["tabs"] });
    },
    onSuccess: (snapshot, id) => {
      // Seed before selecting the tab. The active ReaderTab can therefore paint
      // from the response it already has, without issuing getSession/getNotes/
      // getSuggestions against server state that has not switched yet.
      queryClient.setQueryData<SessionSnapshot>(["session", id], snapshot);
      queryClient.setQueryData<Note[]>(["notes", id], snapshot.notes);
      queryClient.setQueryData<Suggestion[]>(["suggestions", id], snapshot.suggestions);
      const current = queryClient.getQueryData<TabsResult>(["tabs"]);
      if (current) queryClient.setQueryData<TabsResult>(["tabs"], { ...current, activeId: id });
    },
    onError: (error) => {
      // An activation can have reached the server even when its response fails,
      // so refresh every active-tab-derived cache before surfacing the failure.
      invalidateAfterTabChange();
      showError("Switch tab", error);
    },
  });

  const closeTabMutation = useMutation({
    scope: { id: TAB_SCOPE },
    mutationFn: (id: string) => readerApi.closeTab(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["tabs"] });
      const previousTabs = queryClient.getQueryData<TabsResult>(["tabs"]);
      if (previousTabs) {
        queryClient.setQueryData<TabsResult>(["tabs"], {
          tabs: previousTabs.tabs.filter((tab) => tab.id !== id),
          // Asks what the server asks (SessionStore.closeTab), so its answer
          // finds the same Tab in front.
          activeId:
            previousTabs.activeId === id
              ? tabAfterClosing(
                  previousTabs.tabs.map((tab) => tab.id),
                  id,
                )
              : previousTabs.activeId,
        });
      }
      return { previousTabs };
    },
    onSuccess: (result, id) => {
      queryClient.setQueryData<TabsResult>(["tabs"], result);
      queryClient.removeQueries({ queryKey: ["session", id] });
      queryClient.removeQueries({ queryKey: ["notes", id] });
      queryClient.removeQueries({ queryKey: ["suggestions", id] });
      // The tab that inherits focus still needs its own data fetched.
      invalidateSession();
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
      void queryClient.invalidateQueries({ queryKey: ["suggestions"] });
    },
    onError: (error, _id, context) => {
      if (context?.previousTabs) queryClient.setQueryData(["tabs"], context.previousTabs);
      invalidateTabs();
      showError("Close tab", error);
    },
  });

  const openDocumentMutation = useMutation({
    scope: { id: TAB_SCOPE },
    mutationFn: (path: string) => readerApi.openDocument(path),
    onSuccess: (result, path) => {
      // The open response already carries the new tab list and the opened tab's
      // notes/suggestions, so seed them instead of invalidating — otherwise the
      // document the server just sent us gets fetched a second time before the
      // reader paints anything.
      queryClient.setQueryData<TabsResult>(["tabs"], {
        tabs: result.tabs,
        activeId: result.activeId,
      });
      if (result.activeId) {
        const opened = result.tabs.find((tab) => tab.id === result.activeId);
        queryClient.setQueryData<SessionSnapshot>(["session", result.activeId], {
          document: opened?.document ?? null,
          documentContent: result.content,
          notes: result.notes,
          suggestions: result.suggestions,
          homeDirectory: result.homeDirectory,
        });
        queryClient.setQueryData<Note[]>(["notes", result.activeId], result.notes);
        queryClient.setQueryData<Suggestion[]>(
          ["suggestions", result.activeId],
          result.suggestions,
        );
      }
      invalidateRecents();
      callbacks.onOpened?.(path);
    },
    onError: (error) => {
      showError("Open document", error);
    },
  });

  const pickDocumentMutation = useMutation({
    mutationFn: () => pickDocumentFlow(readerApi),
    onSuccess: (path) => {
      if (path) openDocumentMutation.mutate(path);
    },
    onError: (error) => {
      showError("Pick document", error);
    },
  });

  const saveDroppedDocumentMutation = useMutation({
    mutationFn: ({ input }: SaveDroppedMutationInput) => saveDroppedDocumentFlow(readerApi, input),
    onSuccess: (outcome, { tabId, input }) => {
      if (outcome.kind !== "saved") return;
      invalidateAfterTabChange();
      invalidateRecents();
      showSuccess("Document saved");
      callbacks.onSaved?.(tabId, outcome.content, input.readContent());
    },
    onError: (error) => {
      showError("Save dropped file", error);
    },
  });

  const loadNotesMutation = useMutation({
    mutationFn: () => loadNotesFlow(readerApi),
    onSuccess: (outcome) => {
      if (outcome.kind !== "loaded") return;
      invalidateAfterTabChange();
      showSuccess("Notes loaded");
      callbacks.onNotesLoaded?.();
    },
    onError: (error) => {
      showError("Load notes", error);
    },
  });

  return {
    tabs: tabsQuery.data?.tabs ?? [],
    isLoadingTabs: tabsQuery.isPending,
    activeId,
    activeDocument: activeSessionQuery.data?.document ?? null,
    homeDirectory: activeSessionQuery.data?.homeDirectory,
    recents: recentsQuery.isPending ? undefined : (recentsQuery.data ?? []),
    forgetRecent: (path: string) => {
      forgetRecentMutation.mutate(path);
    },
    reveal: (path) => {
      revealMutation.mutate(path);
    },
    activateTab: (id) => {
      activateTabMutation.mutate(id);
    },
    closeTab: (id) => {
      closeTabMutation.mutate(id);
    },
    open: (path) => {
      openDocumentMutation.mutate(path);
    },
    pick: () => {
      pickDocumentMutation.mutate();
    },
    saveDropped: (tabId, input) => {
      saveDroppedDocumentMutation.mutate({ tabId, input });
    },
    load: async () => {
      await loadNotesMutation.mutateAsync();
    },
    refresh: () => {
      invalidateTabs();
      invalidateSession();
      invalidateRecents();
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
      void queryClient.invalidateQueries({ queryKey: ["suggestions"] });
    },
    isOpening: pickDocumentMutation.isPending || openDocumentMutation.isPending,
    openingPath: openDocumentMutation.isPending ? (openDocumentMutation.variables ?? null) : null,
    isSavingDropped: saveDroppedDocumentMutation.isPending,
    isLoadingNotes: loadNotesMutation.isPending,
  };
}
