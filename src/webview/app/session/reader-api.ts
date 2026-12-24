import type {
  AppUpdateState,
  CreateNoteRequest,
  DocumentRef,
  Note,
  NoteStatus,
  PickFileInput,
  SaveNotesInput,
  ShellState,
  Suggestion,
} from "@mdreadr/domain";
import { api } from "../treaty.ts";

export type SessionSnapshot = {
  document: DocumentRef | null;
  documentContent: string | null;
  notes: Note[];
  suggestions: Suggestion[];
  homeDirectory: string;
};

export type OpenDocumentResult = { path: string; content: string };
/**
 * What `/documents/open` answers with: the document *plus* the post-open shell
 * state, so the caller can seed every cache the open invalidates rather than
 * refetching them.
 */
export type OpenDocumentSnapshot = OpenDocumentResult & {
  tabs: TabSummary[];
  activeId: string | null;
  notes: Note[];
  suggestions: Suggestion[];
  homeDirectory: string;
};
export type LoadNotesResult = {
  notes: Note[];
  document?: DocumentRef | null;
  tabId: string | null;
};
export type ApiResult<T> = { data: T | null; error: unknown };

export type TabSummary = { id: string; document: DocumentRef };
export type TabsResult = { tabs: TabSummary[]; activeId: string | null };

export type ReaderApi = {
  getSession(): Promise<SessionSnapshot>;
  getRecents(): Promise<string[]>;
  forgetRecent(path: string): Promise<string[]>;
  getNotes(): Promise<Note[]>;
  openDocument(path: string): Promise<OpenDocumentSnapshot>;
  createDocument(path: string, content: string): Promise<OpenDocumentResult>;
  pickPath(input: PickFileInput): Promise<string | null>;
  createNote(input: CreateNoteRequest): Promise<void>;
  addReply(noteId: string, body: string): Promise<Note>;
  setNoteStatus(noteId: string, status: NoteStatus): Promise<Note>;
  deleteNote(noteId: string): Promise<void>;
  getSuggestions(): Promise<Suggestion[]>;
  setSuggestionStatus(suggestionId: string, status: "accepted" | "rejected"): Promise<Suggestion>;
  saveNotes(input: SaveNotesInput): Promise<void>;
  loadNotes(path: string): Promise<LoadNotesResult>;
  saveDocument(path: string, content: string): Promise<void>;
  getTabs(): Promise<TabsResult>;
  activateTab(id: string): Promise<SessionSnapshot>;
  closeTab(id: string): Promise<TabsResult>;
  getUpdateStatus(): Promise<AppUpdateState>;
  checkForUpdates(): Promise<AppUpdateState>;
  downloadUpdate(): Promise<void>;
  applyUpdate(): Promise<void>;
  /** Shows a file in the platform's file manager. */
  revealFile(path: string): Promise<void>;
  /** Tells the main process what the window holds: its title, and what quitting would lose. */
  reportShell(state: ShellState): Promise<void>;
  log(message: string): void; // fire-and-forget diagnostics
};

/** Extract a human message from an Eden Treaty error shape (moved from useMutationToast.errorMessage). */
export function apiErrorMessage(error: unknown): string {
  if (!error) return "Something went wrong";
  if (typeof error === "string") return error;

  if (typeof error === "object") {
    // Handle Eden Treaty error format and other error shapes
    const anyError = error as Record<string, unknown>;
    if (anyError.value) {
      if (typeof anyError.value === "string") return anyError.value;
      if (typeof anyError.value === "object" && anyError.value !== null) {
        const valObj = anyError.value as Record<string, unknown>;
        if (typeof valObj.error === "string") return valObj.error;
        if (typeof valObj.message === "string") return valObj.message;
      }
    }
    // After `value`, not before: Eden's error is an Error whose own message is
    // the answer's body cast to a string, "[object Object]".
    if (typeof anyError.error === "string") return anyError.error;
    if (typeof anyError.message === "string") return anyError.message;
  }

  try {
    return String(error);
  } catch {
    return "Something went wrong";
  }
}

/** The data of an Eden Treaty answer. Throws a normalized Error, which is how
 *  TanStack Query is told about one. */
export function dataOrThrow<T>(res: ApiResult<T>): T {
  if (res.error) throw new Error(apiErrorMessage(res.error));
  return res.data as T;
}

const readPaths = (value: unknown): string[] =>
  typeof value === "object" &&
  value !== null &&
  "paths" in value &&
  Array.isArray((value as { paths: unknown }).paths)
    ? (value as { paths: string[] }).paths
    : [];

const readOptionalPath = (value: unknown): string | null =>
  typeof value === "object" &&
  value !== null &&
  "path" in value &&
  ((value as { path: unknown }).path === null ||
    typeof (value as { path: unknown }).path === "string")
    ? (value as { path: string | null }).path
    : null;

export const createTreatyReaderApi = (): ReaderApi => ({
  async getSession() {
    return dataOrThrow(await api.session.get());
  },
  async getRecents() {
    const data = dataOrThrow(await api.documents.recent.get());
    return readPaths(data);
  },
  async forgetRecent(path) {
    const data = dataOrThrow(await api.documents.recent.delete({ path }));
    return readPaths(data);
  },
  async getNotes() {
    const data = dataOrThrow(await api.notes.get());
    return data?.notes ?? [];
  },
  async openDocument(path) {
    const data = dataOrThrow(await api.documents.open.post({ path }));
    if (!data || "error" in data) throw new Error("Failed to open document");
    return data;
  },
  async createDocument(path, content) {
    const data = dataOrThrow(await api.documents.create.post({ path, content }));
    if (!data || "error" in data) throw new Error("Failed to save document");
    return data;
  },
  async pickPath(input) {
    const data = dataOrThrow(
      await api.dialogs.pick.post({
        mode: input.mode,
        filters: input.filters,
        defaultPath: input.defaultPath,
      }),
    );
    return readOptionalPath(data);
  },
  async createNote(input) {
    dataOrThrow(
      await api.notes.post({
        anchor: input.anchor,
        body: input.body,
        author: { kind: "human" },
        kind: input.kind ?? "comment",
      }),
    );
  },
  async addReply(noteId, body) {
    const data = dataOrThrow(
      await api.notes({ id: noteId }).replies.post({
        body,
        author: { kind: "human" },
      }),
    );
    if (!data || "error" in data) throw new Error("Failed to add reply");
    return data.note;
  },
  async setNoteStatus(noteId, status) {
    const data = dataOrThrow(await api.notes({ id: noteId }).status.patch({ status }));
    if (!data || "error" in data) throw new Error("Failed to update note status");
    return data.note;
  },
  async deleteNote(noteId) {
    const data = dataOrThrow(await api.notes({ id: noteId }).delete());
    if (!data || "error" in data) throw new Error("Failed to delete note");
  },
  async getSuggestions() {
    const data = dataOrThrow(await api.suggestions.get());
    if (!data || "error" in data) throw new Error("Failed to load suggestions");
    return data.suggestions;
  },
  async setSuggestionStatus(suggestionId, status) {
    const data = dataOrThrow(await api.suggestions({ id: suggestionId }).status.patch({ status }));
    if (!data || "error" in data) throw new Error("Failed to update suggestion status");
    return data.suggestion;
  },
  async saveNotes(input) {
    dataOrThrow(
      await api.notes.save.post({
        path: input.path,
        notes: input.notes,
        document: input.document,
      }),
    );
  },
  async loadNotes(path) {
    const data = dataOrThrow(await api.notes.load.post({ path }));
    if (!data || "error" in data) throw new Error("Failed to load notes");
    return {
      notes: data.notes,
      document: "document" in data ? (data.document ?? null) : null,
      tabId: "tabId" in data ? (data.tabId ?? null) : null,
    };
  },
  async saveDocument(path, content) {
    dataOrThrow(await api.documents.save.post({ path, content }));
  },
  async getTabs() {
    const data = dataOrThrow(await api.documents.tabs.get());
    return data;
  },
  async activateTab(id) {
    const data = dataOrThrow(await api.documents.tabs.activate.post({ id }));
    if (!data || "error" in data) throw new Error("Failed to activate tab");
    return data;
  },
  async closeTab(id) {
    const data = dataOrThrow(await api.documents.tabs.close.post({ id }));
    return data;
  },
  async getUpdateStatus() {
    const data = dataOrThrow(await api.updates.status.get());
    return data as AppUpdateState;
  },
  async checkForUpdates() {
    const data = dataOrThrow(await api.updates.check.post());
    return data as AppUpdateState;
  },
  async downloadUpdate() {
    dataOrThrow(await api.updates.download.post());
  },
  async applyUpdate() {
    dataOrThrow(await api.updates.apply.post());
  },
  async revealFile(path) {
    dataOrThrow(await api.system.reveal.post({ path }));
  },
  async reportShell(state) {
    dataOrThrow(await api.system.shell.post(state));
  },
  log(message) {
    void api.log.post({ message }).catch(() => {});
  },
});
