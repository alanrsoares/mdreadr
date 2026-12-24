import { describe, expect, test } from "bun:test";
import type { DocumentRef, Note, PickFileInput, Suggestion } from "@mdreadr/domain";
import {
  apiErrorMessage,
  dataOrThrow,
  type LoadNotesResult,
  type ReaderApi,
} from "./reader-api.ts";
import {
  loadNotesFlow,
  pickDocumentFlow,
  saveDroppedDocumentFlow,
  saveNotesFlow,
} from "./reader-flows.ts";

const sampleNote: Note = {
  id: "note-1",
  anchor: { kind: "document", blockId: "doc" },
  kind: "comment",
  status: "open",
  replies: [],
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
};

function createInMemoryReaderApi() {
  const pickQueue: Array<string | null> = [];
  let saveNotesCallCount = 0;
  let savedInput: { path: string; notes: Note[]; document?: DocumentRef } | null = null;
  let loadNotesResult: LoadNotesResult = {
    notes: [],
    document: null,
    tabId: null,
  };
  let lastSaveDocumentCall: { path: string; content: string } | null = null;
  let fakeDocumentContent = "";

  const api: ReaderApi = {
    async getSession() {
      return {
        document: null,
        documentContent: null,
        notes: [],
        suggestions: [],
        homeDirectory: "/home/test",
      };
    },
    async getRecents() {
      return [];
    },
    async forgetRecent() {
      return [];
    },
    async getNotes() {
      return [];
    },
    async openDocument(path) {
      return {
        path,
        content: fakeDocumentContent,
        tabs: [{ id: path, document: { path } }],
        activeId: path,
        notes: [],
        suggestions: [],
        homeDirectory: "/home/test",
      };
    },
    async createDocument(path, content) {
      return { path, content };
    },
    async pickPath() {
      if (pickQueue.length === 0) throw new Error("test bug: no scripted pick left");
      return pickQueue.shift() ?? null;
    },
    async createNote() {},
    async addReply() {
      throw new Error("not exercised by these tests");
    },
    async setNoteStatus() {
      throw new Error("not exercised by these tests");
    },
    async getSuggestions() {
      return [];
    },
    async setSuggestionStatus(): Promise<Suggestion> {
      throw new Error("not exercised by these tests");
    },
    async deleteNote() {},
    async saveNotes(input) {
      saveNotesCallCount += 1;
      savedInput = input;
    },
    async loadNotes() {
      return loadNotesResult;
    },
    async saveDocument(path, content) {
      lastSaveDocumentCall = { path, content };
      fakeDocumentContent = content;
    },
    async getTabs() {
      return { tabs: [], activeId: null };
    },
    async activateTab() {
      throw new Error("not exercised by these tests");
    },
    async closeTab() {
      return { tabs: [], activeId: null };
    },
    async getUpdateStatus() {
      return { status: "idle", currentVersion: "0.17.0" };
    },
    async checkForUpdates() {
      return { status: "idle", currentVersion: "0.17.0" };
    },
    async downloadUpdate() {},
    async applyUpdate() {},
    async revealFile() {},
    async reportShell() {},
    log() {},
  };

  return {
    api,
    pushPick: (path: string | null) => pickQueue.push(path),
    getSaveNotesCallCount: () => saveNotesCallCount,
    getSavedInput: () => savedInput,
    setLoadNotesResult: (result: LoadNotesResult) => {
      loadNotesResult = result;
    },
    getLastSaveDocumentCall: () => lastSaveDocumentCall,
  };
}

describe("saveNotesFlow", () => {
  test("cancel: pick returns null -> cancelled, saveNotes not called", async () => {
    const helper = createInMemoryReaderApi();
    helper.pushPick(null);

    const outcome = await saveNotesFlow(helper.api, { notes: [], document: undefined });

    expect(outcome).toEqual({ kind: "cancelled" });
    expect(helper.getSaveNotesCallCount()).toBe(0);
  });

  test("pick returns a path -> saved with the exact notes/document passed through", async () => {
    const helper = createInMemoryReaderApi();
    helper.pushPick("/tmp/notes.json");
    const notes = [sampleNote];
    const document: DocumentRef = { path: "/tmp/doc.md" };

    const outcome = await saveNotesFlow(helper.api, { notes, document });

    expect(outcome).toEqual({ kind: "saved", path: "/tmp/notes.json" });
    expect(helper.getSaveNotesCallCount()).toBe(1);
    expect(helper.getSavedInput()).toEqual({ path: "/tmp/notes.json", notes, document });
  });
});

describe("loadNotesFlow", () => {
  test("cancel: pick returns null -> cancelled", async () => {
    const helper = createInMemoryReaderApi();
    helper.pushPick(null);

    const outcome = await loadNotesFlow(helper.api);

    expect(outcome).toEqual({ kind: "cancelled" });
  });

  test("loaded with a document -> tabId is set", async () => {
    const helper = createInMemoryReaderApi();
    helper.pushPick("/tmp/notes.json");
    helper.setLoadNotesResult({
      notes: [],
      document: { path: "/tmp/doc.md" },
      tabId: "/tmp/doc.md",
    });

    const outcome = await loadNotesFlow(helper.api);

    expect(outcome).toEqual({ kind: "loaded", tabId: "/tmp/doc.md" });
  });

  test("loaded without a document -> tabId is null", async () => {
    const helper = createInMemoryReaderApi();
    helper.pushPick("/tmp/notes.json");
    helper.setLoadNotesResult({ notes: [], document: null, tabId: null });

    const outcome = await loadNotesFlow(helper.api);

    expect(outcome).toEqual({ kind: "loaded", tabId: null });
  });
});

describe("apiErrorMessage", () => {
  test("Eden nested value.error", () => {
    expect(apiErrorMessage({ value: { error: "x" } })).toBe("x");
  });

  test("Eden nested value.message", () => {
    expect(apiErrorMessage({ value: { message: "x" } })).toBe("x");
  });

  test("Eden value as a plain string", () => {
    expect(apiErrorMessage({ value: "x" })).toBe("x");
  });

  test("top-level error field", () => {
    expect(apiErrorMessage({ error: "x" })).toBe("x");
  });

  test("top-level message field", () => {
    expect(apiErrorMessage({ message: "x" })).toBe("x");
  });

  test("Error instance", () => {
    expect(apiErrorMessage(new Error("boom"))).toBe("boom");
  });

  test("plain string", () => {
    expect(apiErrorMessage("just a string")).toBe("just a string");
  });

  test("undefined falls back to a generic message", () => {
    expect(apiErrorMessage(undefined)).toBe("Something went wrong");
  });
});

describe("dataOrThrow", () => {
  test("throws a normalized Error when res.error is set", () => {
    expect(() => dataOrThrow({ data: null, error: { error: "boom" } })).toThrow("boom");
  });

  test("returns data unchanged when there is no error", () => {
    expect(dataOrThrow({ data: { ok: true }, error: null })).toEqual({ ok: true });
  });
});

describe("pickDocumentFlow", () => {
  test("requests pick with mode 'open' and no restrictive filters", async () => {
    let capturedInput: PickFileInput | undefined;
    const helper = createInMemoryReaderApi();
    helper.api.pickPath = async (input) => {
      capturedInput = input;
      return "/tmp/example.txt";
    };

    const picked = await pickDocumentFlow(helper.api);
    expect(picked).toBe("/tmp/example.txt");
    expect(capturedInput).toEqual({ mode: "open" });
  });
});

describe("saveDroppedDocumentFlow", () => {
  test("requests pick with mode 'save', defaultPath, and no restrictive filters", async () => {
    let capturedInput: PickFileInput | undefined;
    const helper = createInMemoryReaderApi();
    helper.api.pickPath = async (input) => {
      capturedInput = input;
      return "/tmp/dropped.txt";
    };

    const outcome = await saveDroppedDocumentFlow(helper.api, {
      name: "dropped.txt",
      readContent: () => "hello",
    });

    expect(outcome).toEqual({ kind: "saved", path: "/tmp/dropped.txt", content: "hello" });
    expect(capturedInput).toEqual({ mode: "save", defaultPath: "dropped.txt" });
  });

  test("writes what was typed while the picker was open", async () => {
    let text = "hello";
    const helper = createInMemoryReaderApi();
    helper.api.pickPath = async () => {
      text = "hello, and more";
      return "/tmp/dropped.txt";
    };

    const outcome = await saveDroppedDocumentFlow(helper.api, {
      name: "dropped.txt",
      readContent: () => text,
    });

    expect(outcome).toMatchObject({ content: "hello, and more" });
  });
});
