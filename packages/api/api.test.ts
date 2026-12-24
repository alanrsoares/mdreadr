import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sessionTokens } from "../../packages/api/auth.ts";
import {
  app,
  sessionStore,
  shellService,
  startServer,
  updateService,
} from "../../packages/api/index.ts";
import type { ShellState } from "../../packages/domain/index.ts";

const authHeaders = (token?: string): Record<string, string> =>
  token ? { Authorization: `Bearer ${token}` } : {};

const post = (url: string, path: string, body: unknown, token?: string) =>
  app.handle(
    new Request(`${url}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders(token) },
      body: JSON.stringify(body),
    }),
  );

const patch = (url: string, path: string, body: unknown, token?: string) =>
  app.handle(
    new Request(`${url}${path}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeaders(token) },
      body: JSON.stringify(body),
    }),
  );

const del = (url: string, path: string, token?: string) =>
  app.handle(new Request(`${url}${path}`, { method: "DELETE", headers: authHeaders(token) }));

const get = (url: string, path: string, token?: string) =>
  app.handle(new Request(`${url}${path}`, { headers: authHeaders(token) }));

describe("mdreadr api", () => {
  test("health and notes roundtrip", async () => {
    const { url } = startServer(0);
    sessionStore.setNotes([]);

    const health = await app.handle(new Request(`${url}/health`));
    expect(health?.status).toBe(200);

    const create = await app.handle(
      new Request(`${url}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anchor: { kind: "document", blockId: "document-root" },
          body: "Review this",
          author: { kind: "human" },
        }),
      }),
    );
    expect(create?.status).toBe(200);

    const notes = await app.handle(new Request(`${url}/notes`));
    const json = await notes?.json();
    expect(json.notes).toHaveLength(1);
  });

  describe("DELETE /notes/:id", () => {
    afterEach(() => {
      sessionStore.setNotes([]);
    });

    test("removes the note and journals the deletion", async () => {
      const { url } = startServer(0);
      sessionStore.setNotes([]);

      const created = await post(url, "/notes", {
        anchor: { kind: "document", blockId: "document-root" },
        body: "Typo, ignore me",
        author: { kind: "human" },
      });
      const { note } = await (created as Response).json();
      const since = sessionStore.latestSeq() - 1;

      const response = await del(url, `/notes/${note.id}`, sessionTokens.webviewToken);
      expect(response?.status).toBe(200);
      expect(sessionStore.getNotes()).toHaveLength(0);
      expect(sessionStore.getEvents(since).some((entry) => entry.type === "note_deleted")).toBe(
        true,
      );
    });

    test("404s for a note the session does not have", async () => {
      const { url } = startServer(0);
      sessionStore.setNotes([]);

      const response = await del(url, "/notes/nope", sessionTokens.webviewToken);
      expect(response?.status).toBe(404);
    });

    test("refuses an unauthorized caller, so an agent cannot delete a reviewer's note", async () => {
      const { url } = startServer(0);
      sessionStore.setNotes([]);

      const created = await post(url, "/notes", {
        anchor: { kind: "document", blockId: "document-root" },
        body: "Keep me",
        author: { kind: "human" },
      });
      const { note } = await (created as Response).json();

      const response = await del(url, `/notes/${note.id}`);

      expect(response?.status).toBe(401);
      expect(sessionStore.getNotes()).toHaveLength(1);
    });
  });

  describe("/events + /events/wait", () => {
    afterEach(() => {
      sessionStore.setNotes([]);
    });

    type SeqEvent = { seq: number };
    type EventsBody = { events: SeqEvent[] };

    async function currentMaxSeq(url: string): Promise<number> {
      const response = await get(url, "/events?sinceSeq=0");
      if (!response) throw new Error("expected /events response");
      const { events } = (await response.json()) as EventsBody;
      return events.reduce((max, event) => Math.max(max, event.seq), 0);
    }

    test("/events returns journal entries newer than sinceSeq", async () => {
      const { url } = startServer(0);
      const sinceSeq = await currentMaxSeq(url);

      await post(url, "/notes", {
        anchor: { kind: "document", blockId: "document-root" },
        body: "Review this",
        author: { kind: "human" },
      });

      const response = await get(url, `/events?sinceSeq=${sinceSeq}`);
      expect(response?.status).toBe(200);
      const json = await response?.json();
      expect(json.events).toHaveLength(1);
      expect(json.events[0].type).toBe("note_added");
    });

    test("/events 400s on a non-numeric sinceSeq", async () => {
      const { url } = startServer(0);

      const response = await get(url, "/events?sinceSeq=nope");

      expect(response?.status).toBe(400);
      const json = await response?.json();
      expect(json.code).toBe("ValidationError");
    });

    test("/events/wait resolves as soon as activity lands", async () => {
      const { url } = startServer(0);
      const sinceSeq = await currentMaxSeq(url);

      const pending = get(url, `/events/wait?sinceSeq=${sinceSeq}&timeoutMs=5000`);
      await post(url, "/notes", {
        anchor: { kind: "document", blockId: "document-root" },
        body: "Review this",
        author: { kind: "human" },
      });

      const response = await pending;
      expect(response?.status).toBe(200);
      const json = await response?.json();
      expect(json.events).toHaveLength(1);
      expect(json.events[0].type).toBe("note_added");
    });

    test("/events/wait times out with empty events when nothing happens", async () => {
      const { url } = startServer(0);
      const sinceSeq = await currentMaxSeq(url);

      const response = await get(url, `/events/wait?sinceSeq=${sinceSeq}&timeoutMs=50`);

      expect(response?.status).toBe(200);
      const json = await response?.json();
      expect(json.events).toEqual([]);
    });
  });

  describe("/documents/asset", () => {
    let dir: string;

    afterEach(async () => {
      sessionStore.clearDocument();
      if (dir) await rm(dir, { recursive: true, force: true });
    });

    test("403s when doc does not match the currently open document", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-asset-"));
      const docPath = join(dir, "doc.md");
      sessionStore.setDocument({ path: docPath }, "# Doc");

      const response = await app.handle(
        new Request(
          `${url}/documents/asset?doc=${encodeURIComponent(join(dir, "other.md"))}&src=hero.png`,
        ),
      );

      expect(response?.status).toBe(403);
    });

    test("200s when the asset exists next to the open document", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-asset-"));
      const docPath = join(dir, "doc.md");
      await writeFile(join(dir, "hero.png"), "fake-image-bytes");
      sessionStore.setDocument({ path: docPath }, "# Doc");

      const response = await app.handle(
        new Request(`${url}/documents/asset?doc=${encodeURIComponent(docPath)}&src=hero.png`),
      );

      expect(response?.status).toBe(200);
    });

    test("404s when the asset is missing", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-asset-"));
      const docPath = join(dir, "doc.md");
      sessionStore.setDocument({ path: docPath }, "# Doc");

      const response = await app.handle(
        new Request(`${url}/documents/asset?doc=${encodeURIComponent(docPath)}&src=missing.png`),
      );

      expect(response?.status).toBe(404);
    });
  });

  describe("/documents/save", () => {
    let dir: string;

    afterEach(async () => {
      sessionStore.clearDocument();
      if (dir) await rm(dir, { recursive: true, force: true });
    });

    test("401s without the webview token", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-save-"));
      const docPath = join(dir, "doc.md");

      const response = await post(url, "/documents/save", { path: docPath, content: "new" });

      expect(response?.status).toBe(401);
    });

    test("403s with nothing open", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-save-"));
      const docPath = join(dir, "doc.md");

      const response = await post(
        url,
        "/documents/save",
        { path: docPath, content: "new" },
        sessionTokens.webviewToken,
      );

      expect(response?.status).toBe(403);
      const json = await response?.json();
      expect(json.code).toBe("DocumentNotOpen");
    });

    test("saves the open document and updates the session", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-save-"));
      const docPath = join(dir, "doc.md");
      await writeFile(docPath, "original");

      const open = await post(url, "/documents/open", { path: docPath });
      expect(open?.status).toBe(200);

      const response = await post(
        url,
        "/documents/save",
        { path: docPath, content: "updated" },
        sessionTokens.webviewToken,
      );
      expect(response?.status).toBe(200);
      const json = await response?.json();
      expect(json.path).toBe(docPath);

      const onDisk = await Bun.file(docPath).text();
      expect(onDisk).toBe("updated");

      const session = await app.handle(new Request(`${url}/session`));
      const sessionJson = await session?.json();
      expect(sessionJson.documentContent).toBe("updated");
    });

    test("400s on an invalid body", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-save-"));
      const docPath = join(dir, "doc.md");
      await writeFile(docPath, "original");
      await post(url, "/documents/open", { path: docPath });

      const response = await post(
        url,
        "/documents/save",
        { path: docPath },
        sessionTokens.webviewToken,
      );

      expect(response?.status).toBe(400);
      const json = await response?.json();
      expect(json.code).toBe("ValidationError");
    });
  });

  describe("/notes/save + /notes/load", () => {
    let dir: string;

    afterEach(async () => {
      if (dir) await rm(dir, { recursive: true, force: true });
    });

    test("round-trips notes through a saved file", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-notes-"));
      const notesPath = join(dir, "notes.json");
      const notes = [
        {
          id: "note-1",
          anchor: { kind: "document" as const, blockId: "doc" },
          kind: "comment" as const,
          status: "open" as const,
          replies: [
            {
              id: "reply-1",
              author: { kind: "human" as const },
              body: "hi",
              createdAt: "2024-01-01T00:00:00.000Z",
            },
          ],
          createdAt: "2024-01-01T00:00:00.000Z",
          updatedAt: "2024-01-01T00:00:00.000Z",
        },
      ];

      const save = await post(url, "/notes/save", { path: notesPath, notes });
      expect(save?.status).toBe(200);

      const load = await post(url, "/notes/load", { path: notesPath }, sessionTokens.webviewToken);
      expect(load?.status).toBe(200);
      const json = await load?.json();
      expect(json.notes).toEqual(notes);
    });

    test("rejects a notes file with an unsupported schemaVersion", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-notes-"));
      const notesPath = join(dir, "bad-notes.json");
      await writeFile(
        notesPath,
        JSON.stringify({ schemaVersion: 2, notes: [] satisfies unknown[] }),
      );

      const load = await post(url, "/notes/load", { path: notesPath }, sessionTokens.webviewToken);

      expect(load?.status).toBe(400);
      const json = await load?.json();
      expect(json.code).toBe("InvalidNotesFile");
    });

    test("401s without the webview token", async () => {
      const { url } = startServer(0);
      dir = await mkdtemp(join(tmpdir(), "mdreadr-notes-"));
      const notesPath = join(dir, "notes.json");
      await writeFile(notesPath, JSON.stringify({ schemaVersion: 1, notes: [] }));

      const load = await post(url, "/notes/load", { path: notesPath });

      expect(load?.status).toBe(401);
    });
  });

  describe("/notes/:id/replies and /notes/:id/status", () => {
    afterEach(() => {
      sessionStore.setNotes([]);
    });

    test("adds a reply on the happy path and 404s for an unknown note", async () => {
      const { url } = startServer(0);
      sessionStore.setNotes([]);

      const create = await post(url, "/notes", {
        anchor: { kind: "document", blockId: "document-root" },
        body: "Review this",
        author: { kind: "human" },
      });
      const created = await create?.json();
      expect(created.note.replies).toHaveLength(1);

      const reply = await post(url, `/notes/${created.note.id}/replies`, {
        body: "Following up",
        author: { kind: "human" },
      });
      expect(reply?.status).toBe(200);
      const replyJson = await reply?.json();
      expect(replyJson.note.replies).toHaveLength(2);

      const missing = await post(url, "/notes/does-not-exist/replies", {
        body: "Following up",
        author: { kind: "human" },
      });
      expect(missing?.status).toBe(404);
    });

    test("updates status on the happy path and 404s for an unknown note", async () => {
      const { url } = startServer(0);
      sessionStore.setNotes([]);

      const create = await post(url, "/notes", {
        anchor: { kind: "document", blockId: "document-root" },
        body: "Review this",
        author: { kind: "human" },
      });
      const created = await create?.json();

      const update = await app.handle(
        new Request(`${url}/notes/${created.note.id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "resolved" }),
        }),
      );
      expect(update?.status).toBe(200);
      const updateJson = await update?.json();
      expect(updateJson.note.status).toBe("resolved");

      const missing = await app.handle(
        new Request(`${url}/notes/does-not-exist/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "resolved" }),
        }),
      );
      expect(missing?.status).toBe(404);
    });
  });

  describe("/suggestions", () => {
    afterEach(() => {
      sessionStore.setSuggestions([]);
      sessionStore.clearDocument();
    });

    test("401s without either token", async () => {
      const { url } = startServer(0);

      const listResponse = await get(url, "/suggestions");
      expect(listResponse?.status).toBe(401);

      const createResponse = await post(url, "/suggestions", {
        anchor: { kind: "document", blockId: "document-root" },
        replacementText: "new text",
        author: { kind: "agent" },
      });
      expect(createResponse?.status).toBe(401);
    });

    test("creates, lists, and rejects a suggestion with either token", async () => {
      const { url } = startServer(0);

      const create = await post(
        url,
        "/suggestions",
        {
          anchor: { kind: "document", blockId: "document-root" },
          replacementText: "new text",
          author: { kind: "agent" },
        },
        sessionTokens.agentToken,
      );
      expect(create?.status).toBe(200);
      const created = await create?.json();
      expect(created.suggestion.status).toBe("pending");

      const list = await get(url, "/suggestions", sessionTokens.webviewToken);
      expect(list?.status).toBe(200);
      const listed = await list?.json();
      expect(listed.suggestions).toHaveLength(1);

      const reject = await patch(
        url,
        `/suggestions/${created.suggestion.id}/status`,
        { status: "rejected" },
        sessionTokens.webviewToken,
      );
      expect(reject?.status).toBe(200);
      const rejected = await reject?.json();
      expect(rejected.suggestion.status).toBe("rejected");
    });

    test("404s on an unknown suggestion id", async () => {
      const { url } = startServer(0);

      const response = await patch(
        url,
        "/suggestions/does-not-exist/status",
        { status: "accepted" },
        sessionTokens.webviewToken,
      );

      expect(response?.status).toBe(404);
    });

    test("403s accepting a suggestion with no Document open", async () => {
      const { url } = startServer(0);
      sessionStore.clearDocument();

      const create = await post(
        url,
        "/suggestions",
        {
          anchor: { kind: "document", blockId: "document-root" },
          replacementText: "new text",
          author: { kind: "agent" },
        },
        sessionTokens.agentToken,
      );
      const created = await create?.json();

      const accept = await patch(
        url,
        `/suggestions/${created.suggestion.id}/status`,
        { status: "accepted" },
        sessionTokens.webviewToken,
      );

      expect(accept?.status).toBe(403);
      const json = await accept?.json();
      expect(json.code).toBe("DocumentNotOpen");
    });

    test("auto-completes an accepted suggestion once its replacement lands on save", async () => {
      const { url } = startServer(0);
      const dir = await mkdtemp(join(tmpdir(), "mdreadr-suggestions-"));
      const docPath = join(dir, "doc.md");
      await writeFile(docPath, "# Title\n\noriginal body\n");

      try {
        await post(url, "/documents/open", { path: docPath });

        const create = await post(
          url,
          "/suggestions",
          {
            anchor: { kind: "document", blockId: "document-root" },
            replacementText: "# Title\n\nupdated body\n",
            author: { kind: "agent" },
          },
          sessionTokens.agentToken,
        );
        const created = await create?.json();

        await patch(
          url,
          `/suggestions/${created.suggestion.id}/status`,
          { status: "accepted" },
          sessionTokens.webviewToken,
        );

        const save = await post(
          url,
          "/documents/save",
          { path: docPath, content: "# Title\n\nupdated body\n" },
          sessionTokens.webviewToken,
        );
        expect(save?.status).toBe(200);

        const list = await get(url, "/suggestions", sessionTokens.webviewToken);
        const listed = await list?.json();
        expect(listed.suggestions[0].status).toBe("completed");
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  });

  describe("/system/shell + /system/reveal", () => {
    const state: ShellState = { document: "notes.md", unsaved: ["notes.md"] };

    test("401s without the webview token", async () => {
      const { url } = startServer(0);

      expect((await post(url, "/system/shell", state))?.status).toBe(401);
      expect((await post(url, "/system/reveal", { path: "/a.md" }))?.status).toBe(401);
    });

    test("hands the window's state to the main process", async () => {
      const { url } = startServer(0);
      const reported: ShellState[] = [];
      shellService.setHandler((next) => reported.push(next));

      const response = await post(url, "/system/shell", state, sessionTokens.webviewToken);

      expect(response?.status).toBe(200);
      expect(reported).toEqual([state]);
    });

    test("404s for a file that is gone", async () => {
      const { url } = startServer(0);
      const path = "/nope/missing.md";

      const response = await post(url, "/system/reveal", { path }, sessionTokens.webviewToken);

      expect(response?.status).toBe(404);
    });
  });

  describe("/mcp/clients", () => {
    test("401s without the webview token", async () => {
      const { url } = startServer(0);

      const response = await get(url, "/mcp/clients");

      expect(response?.status).toBe(401);
    });

    test("reports the connected client list with the webview token", async () => {
      const { url } = startServer(0);

      const response = await get(url, "/mcp/clients", sessionTokens.webviewToken);

      expect(response?.status).toBe(200);
      const json = await response?.json();
      expect(Array.isArray(json.clients)).toBe(true);
      expect(json.count).toBe(json.clients.length);
    });
  });

  describe("/updates", () => {
    test("401s without the webview token", async () => {
      const { url } = startServer(0);

      const statusRes = await get(url, "/updates/status");
      expect(statusRes?.status).toBe(401);

      const checkRes = await post(url, "/updates/check", {});
      expect(checkRes?.status).toBe(401);

      const dlRes = await post(url, "/updates/download", {});
      expect(dlRes?.status).toBe(401);

      const applyRes = await post(url, "/updates/apply", {});
      expect(applyRes?.status).toBe(401);
    });

    test("GET /updates/status returns current update status with webview token", async () => {
      const { url } = startServer(0);
      updateService.setHandler({
        getStatus: () => ({
          status: "available",
          currentVersion: "0.17.0",
          latestVersion: "0.18.0",
        }),
        check: async () => ({
          status: "available",
          currentVersion: "0.17.0",
          latestVersion: "0.18.0",
        }),
        download: async () => {},
        apply: async () => {},
      });

      const response = await get(url, "/updates/status", sessionTokens.webviewToken);
      expect(response?.status).toBe(200);
      const json = await response?.json();
      expect(json.status).toBe("available");
      expect(json.latestVersion).toBe("0.18.0");
    });

    test("POST /updates/check triggers check with webview token", async () => {
      const { url } = startServer(0);
      let checked = false;
      updateService.setHandler({
        getStatus: () => ({ status: "idle", currentVersion: "0.17.0" }),
        check: async () => {
          checked = true;
          return { status: "up-to-date", currentVersion: "0.17.0" };
        },
        download: async () => {},
        apply: async () => {},
      });

      const response = await post(url, "/updates/check", {}, sessionTokens.webviewToken);
      expect(response?.status).toBe(200);
      const json = await response?.json();
      expect(checked).toBe(true);
      expect(json.status).toBe("up-to-date");
    });

    test("POST /updates/download and POST /updates/apply invoke handlers with webview token", async () => {
      const { url } = startServer(0);
      let downloaded = false;
      let applied = false;
      updateService.setHandler({
        getStatus: () => ({ status: "idle", currentVersion: "0.17.0" }),
        check: async () => ({ status: "idle", currentVersion: "0.17.0" }),
        download: async () => {
          downloaded = true;
        },
        apply: async () => {
          applied = true;
        },
      });

      const dlResponse = await post(url, "/updates/download", {}, sessionTokens.webviewToken);
      expect(dlResponse?.status).toBe(200);
      expect(downloaded).toBe(true);

      const applyResponse = await post(url, "/updates/apply", {}, sessionTokens.webviewToken);
      expect(applyResponse?.status).toBe(200);
      expect(applied).toBe(true);
    });
  });

  test("switches and closes a tab whose id is a path with awkward characters", async () => {
    const { url } = startServer(0);
    const dir = await mkdtemp(join(tmpdir(), "mdreadr tabs %2F-"));
    const [first, second] = [join(dir, "one #1.md"), join(dir, "two.md")];
    await Promise.all([writeFile(first, "# One"), writeFile(second, "# Two")]);
    await post(url, "/documents/open", { path: first });
    await post(url, "/documents/open", { path: second });
    expect(sessionStore.activeTabId).toBe(second);

    expect((await post(url, "/documents/tabs/activate", { id: first })).status).toBe(200);
    expect(sessionStore.activeTabId).toBe(first);

    expect((await post(url, "/documents/tabs/close", { id: first })).status).toBe(200);
    expect(sessionStore.listTabs().map((tab) => tab.id)).not.toContain(first);
    await post(url, "/documents/tabs/close", { id: second });
    await rm(dir, { recursive: true, force: true });
  });
});
