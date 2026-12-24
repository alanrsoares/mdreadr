import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cors } from "@elysiajs/cors";
import { match } from "@onrails/pattern";
import { isErr } from "@onrails/result";
import { Elysia } from "elysia";
import {
  addReply,
  backfillNoteDocument,
  buildNotesFilePayload,
  createNote,
  createSuggestion,
  findNote,
  findSuggestion,
  type NotesDomainError,
  parseNotesFileJson,
  resolveBlockText,
  type SuggestionDomainError,
  setNoteStatus,
  setSuggestionStatus,
} from "../domain/index.ts";
import {
  AddReplyBodySchema,
  CreateNoteBodySchema,
  CreateSuggestionBodySchema,
  LoadNotesBodySchema,
  NotesFileSchema,
  OpenDocumentBodySchema,
  OpenExternalBodySchema,
  PickFileBodySchema,
  RevealBodySchema,
  SaveDocumentBodySchema,
  SaveNotesBodySchema,
  ShellStateSchema,
  TabBodySchema,
  UpdateNoteStatusBodySchema,
  UpdateSuggestionStatusBodySchema,
} from "../domain/schemas/index.ts";
import { isAgentAuthorized, isWebviewAuthorized, revokeAgentToken, sessionTokens } from "./auth.ts";
import { configFilePath, ensureConfigDir, homeDir } from "./config-paths.ts";
import { DEFAULT_API_PORT } from "./default-port.ts";
import { documentSession } from "./document-session.ts";
import {
  pickNativePath,
  readJsonFile,
  resolveAssetPath,
  toDocumentHttpError,
  writeTextFile,
} from "./documents.ts";
import { openExternalUrl, revealFile } from "./external.ts";
import {
  DEFAULT_WAIT_TIMEOUT_MS,
  getConnectedClients,
  handleMcpRequest,
  MAX_WAIT_TIMEOUT_MS,
} from "./mcp/index.ts";
import { forgetRecent, readRecents, toRecentsHttpError } from "./recents.ts";
import { sessionStore } from "./session.ts";
import { shellService } from "./shell.ts";
import { updateService } from "./updates.ts";

function domainError(error: NotesDomainError): { error: string; code: string } {
  switch (error._tag) {
    case "InvalidNotesFile":
      return { error: error.message, code: error._tag };
    case "NoteNotFound":
      return { error: `Note not found: ${error.id}`, code: error._tag };
  }
}

const suggestionDomainError = (error: SuggestionDomainError): { error: string; code: string } => ({
  error: `Suggestion not found: ${error.id}`,
  code: error._tag,
});

const unauthorized = { error: "Unauthorized", code: "Unauthorized" } as const;

/** Only the webview may write to disk or read arbitrary paths (/documents/save, /notes/load). */
const isWebviewRequest = (request: Request): boolean => isWebviewAuthorized(request);

/** Only the MCP transport entry points require the agent token. */
const isAgentRequest = (request: Request): boolean => isAgentAuthorized(request);

/** Suggestions are read/actioned by the webview and proposed by the agent — either token works. */
const isAgentOrWebviewRequest = (request: Request): boolean =>
  isAgentAuthorized(request) || isWebviewAuthorized(request);

export const app = new Elysia()
  .use(
    cors({
      origin: true,
      credentials: true,
    }),
  )
  .get("/health", () => ({ ok: true as const }))
  .post("/log", ({ body }) => {
    const msg = (body as { message: string })?.message;
    console.log(`[webview-log] ${msg}`);
    try {
      require("node:fs").appendFileSync(
        "/tmp/mdreadr-webview.log",
        `[${new Date().toISOString()}] ${msg}\n`,
      );
    } catch {}
    return { ok: true };
  })
  .get("/session", () => sessionStore.snapshot())
  .get("/events", ({ query, set }) => {
    const sinceSeq = query.sinceSeq === undefined ? 0 : Number(query.sinceSeq);
    if (!Number.isFinite(sinceSeq) || sinceSeq < 0) {
      set.status = 400;
      return { error: "sinceSeq must be a non-negative number", code: "ValidationError" };
    }
    return {
      events: sessionStore.getEnrichedEvents(sinceSeq),
      latestSeq: sessionStore.latestSeq(),
    };
  })
  // Long-poll twin of the MCP wait_for_activity tool: blocks until session
  // activity newer than sinceSeq lands (or timeoutMs elapses), so a detached
  // watcher process can park on it and exit the moment something happens.
  // Journal metadata only, loopback-only server — unauthenticated like /notes.
  .get("/events/wait", async ({ query, set }) => {
    const sinceSeq = query.sinceSeq === undefined ? 0 : Number(query.sinceSeq);
    if (!Number.isFinite(sinceSeq) || sinceSeq < 0) {
      set.status = 400;
      return { error: "sinceSeq must be a non-negative number", code: "ValidationError" };
    }
    const requestedTimeoutMs =
      query.timeoutMs === undefined ? DEFAULT_WAIT_TIMEOUT_MS : Number(query.timeoutMs);
    if (!Number.isFinite(requestedTimeoutMs) || requestedTimeoutMs < 0) {
      set.status = 400;
      return { error: "timeoutMs must be a non-negative number", code: "ValidationError" };
    }
    const events = await sessionStore.waitForActivity(
      sinceSeq,
      Math.min(requestedTimeoutMs, MAX_WAIT_TIMEOUT_MS),
    );
    return {
      events: sessionStore.enrichEvents(events),
      latestSeq: sessionStore.latestSeq(),
    };
  })
  .get("/documents/recent", async ({ set }) => {
    const result = await readRecents();
    if (isErr(result)) {
      set.status = 500;
      return toRecentsHttpError(result.error);
    }
    return { paths: result.value };
  })
  .delete(
    "/documents/recent",
    async ({ body, set }) => {
      const parsed = OpenDocumentBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 422;
        return { error: parsed.error.message };
      }
      const result = await forgetRecent(parsed.data.path);
      if (isErr(result)) {
        set.status = 500;
        return toRecentsHttpError(result.error);
      }
      return { paths: result.value };
    },
    { body: OpenDocumentBodySchema },
  )
  .post(
    "/documents/open",
    async ({ body, set }) => {
      const parsed = OpenDocumentBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const result = await documentSession.open(parsed.data.path);
      if (isErr(result)) {
        set.status = match(result.error._tag)
          .with("DocumentNotFound", () => 404)
          .with("DocumentReadFailed", () => 500)
          .exhaustive();
        return toDocumentHttpError(result.error);
      }

      // The tab list and the newly active tab's notes/suggestions ride along, so
      // the webview can paint the opened document from this one response instead
      // of chasing it with a tabs + session + notes + suggestions refetch.
      const snapshot = sessionStore.snapshot();
      return {
        path: result.value.path,
        content: result.value.content,
        tabs: sessionStore.listTabs(),
        activeId: sessionStore.activeTabId,
        notes: snapshot.notes,
        suggestions: snapshot.suggestions,
        homeDirectory: snapshot.homeDirectory,
      };
    },
    {
      body: OpenDocumentBodySchema,
    },
  )
  // Save As for a dropped/unsaved Document (no path yet, e.g. drag-and-drop content
  // the webview read itself since it can't read the source path — see onDrop).
  .post(
    "/documents/create",
    async ({ body, request, set }) => {
      if (!isWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }

      const parsed = SaveDocumentBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const result = await documentSession.createAndOpen(parsed.data.path, parsed.data.content);
      if (isErr(result)) {
        set.status = match(result.error._tag)
          .with("DocumentNotFound", () => 404)
          .with("DocumentReadFailed", () => 500)
          .exhaustive();
        return toDocumentHttpError(result.error);
      }

      return {
        path: result.value.path,
        content: result.value.content,
      };
    },
    {
      body: SaveDocumentBodySchema,
    },
  )
  .get("/documents/tabs", () => ({
    tabs: sessionStore.listTabs(),
    activeId: sessionStore.activeTabId,
  }))
  // A tab's id is its file path, so it travels in the body: how much of an
  // encoded path a router decodes in a URL segment is the router's own business.
  .post(
    "/documents/tabs/activate",
    ({ body, set }) => {
      const exists = sessionStore.listTabs().some((tab) => tab.id === body.id);
      if (!exists) {
        set.status = 404;
        return { error: `Tab not found: ${body.id}`, code: "TabNotFound" };
      }
      sessionStore.activateTab(body.id);
      documentSession.persistTabs();
      return sessionStore.snapshot();
    },
    { body: TabBodySchema },
  )
  .post(
    "/documents/tabs/close",
    ({ body }) => {
      documentSession.closeTab(body.id);
      return { tabs: sessionStore.listTabs(), activeId: sessionStore.activeTabId };
    },
    { body: TabBodySchema },
  )
  // Serves images referenced relative to the currently open Document. Scoped
  // to that Document so the endpoint cannot be used to probe arbitrary paths.
  .get("/documents/asset", async ({ query, set }) => {
    const { doc, src } = query;
    if (
      typeof doc !== "string" ||
      doc.length === 0 ||
      typeof src !== "string" ||
      src.length === 0
    ) {
      set.status = 400;
      return { error: "doc and src query params are required", code: "ValidationError" };
    }

    if (!documentSession.isAssetAllowed(doc)) {
      set.status = 403;
      return { error: "Asset requests must reference the open Document", code: "AssetForbidden" };
    }

    const file = Bun.file(resolveAssetPath(doc, src));
    if (!(await file.exists())) {
      set.status = 404;
      return { error: `Asset not found: ${src}`, code: "AssetNotFound" };
    }

    return file;
  })
  .post(
    "/documents/save",
    async ({ body, request, set }) => {
      if (!isWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }

      const parsed = SaveDocumentBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const result = await documentSession.save(parsed.data.path, parsed.data.content);
      if (isErr(result)) {
        return match(result.error)
          .with({ _tag: "DocumentNotOpen" }, () => {
            set.status = 403;
            return { error: "Only the open Document can be saved", code: "DocumentNotOpen" };
          })
          .with({ _tag: "WriteFailed" }, (error) => {
            set.status = 500;
            return { error: error.message, code: "WriteFailed" };
          })
          .exhaustive();
      }

      // A Suggestion accepted into the Draft only becomes "completed" once its
      // replacementText has actually landed on disk at its anchor.
      for (const suggestion of sessionStore.getSuggestions()) {
        if (suggestion.status !== "accepted") continue;
        const resolved = resolveBlockText(parsed.data.content, suggestion.anchor);
        if (resolved === suggestion.replacementText) {
          sessionStore.suggestionStatusChanged(setSuggestionStatus(suggestion, "completed"));
        }
      }

      return { path: parsed.data.path };
    },
    // No route-level `body` schema here: Elysia validates a declared body
    // schema before the handler runs and returns its own 422 on failure,
    // preempting the manual `safeParse` 400/ValidationError path below (a
    // pre-existing quirk shared by every schema-guarded route in this file,
    // just never exercised by a test until this one). Parsing manually
    // inside the handler is what actually produces the intended 400 here.
  )
  .get("/notes", () => ({ notes: sessionStore.getNotes() }))
  .post(
    "/notes",
    ({ body, set }) => {
      const parsed = CreateNoteBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const note = createNote(parsed.data, sessionStore.snapshot().document ?? undefined);
      sessionStore.addNote(note);
      return { note };
    },
    { body: CreateNoteBodySchema },
  )
  .post(
    "/notes/:id/replies",
    ({ body, params, set }) => {
      const parsed = AddReplyBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const found = findNote(sessionStore.getNotes(), params.id);
      if (isErr(found)) {
        set.status = 404;
        return domainError(found.error);
      }

      const updated = addReply(found.value, parsed.data);
      sessionStore.noteReplied(updated);
      return { note: updated };
    },
    { body: AddReplyBodySchema },
  )
  .patch(
    "/notes/:id/status",
    ({ body, params, set }) => {
      const parsed = UpdateNoteStatusBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const found = findNote(sessionStore.getNotes(), params.id);
      if (isErr(found)) {
        set.status = 404;
        return domainError(found.error);
      }

      const updated = setNoteStatus(found.value, parsed.data.status);
      sessionStore.noteStatusChanged(updated);
      return { note: updated };
    },
    { body: UpdateNoteStatusBodySchema },
  )
  .delete("/notes/:id", ({ params, request, set }) => {
    // Deleting is the reader's alone. Creating and replying are things an
    // agent legitimately does, so those routes stay open on the loopback API;
    // removing a human's thread is not, and there is no MCP tool for it
    // either. Without this check the tool an agent cannot call is still one
    // HTTP request away.
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }

    // 404 rather than a silent ok: the webview only offers delete on a thread
    // it is rendering, so a miss means its list and the session disagree.
    const found = findNote(sessionStore.getNotes(), params.id);
    if (isErr(found)) {
      set.status = 404;
      return domainError(found.error);
    }

    sessionStore.noteDeleted(params.id);
    return { id: params.id };
  })
  .post(
    "/notes/save",
    async ({ body, set }) => {
      const parsed = SaveNotesBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const payload = NotesFileSchema.parse(
        buildNotesFilePayload(
          parsed.data.document ?? sessionStore.snapshot().document ?? undefined,
          parsed.data.notes,
        ),
      );

      const result = await writeTextFile(parsed.data.path, `${JSON.stringify(payload, null, 2)}\n`);

      if (isErr(result)) {
        set.status = 500;
        return { error: result.error.message, code: result.error._tag };
      }

      return { ok: true as const, path: parsed.data.path };
    },
    { body: SaveNotesBodySchema },
  )
  .post(
    "/notes/load",
    async ({ body, request, set }) => {
      if (!isWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }

      const parsed = LoadNotesBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const raw = await readJsonFile(parsed.data.path);
      if (isErr(raw)) {
        set.status = 500;
        return { error: raw.error.message, code: raw.error._tag };
      }

      const notesFile = parseNotesFileJson(raw.value);
      if (isErr(notesFile)) {
        set.status = 400;
        return domainError(notesFile.error);
      }

      const backfilled = backfillNoteDocument(notesFile.value);

      if (backfilled.document) {
        const opened = await documentSession.open(backfilled.document.path);
        if (isErr(opened)) {
          set.status = opened.error._tag === "DocumentNotFound" ? 404 : 500;
          return toDocumentHttpError(opened.error);
        }
      } else {
        sessionStore.clearDocument();
      }

      sessionStore.setNotes(backfilled.notes);

      return {
        notes: backfilled.notes,
        document: backfilled.document,
        tabId: sessionStore.activeTabId,
      };
    },
    { body: LoadNotesBodySchema },
  )
  .get("/suggestions", ({ request, set }) => {
    if (!isAgentOrWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    return { suggestions: sessionStore.getSuggestions() };
  })
  .post(
    "/suggestions",
    ({ body, request, set }) => {
      if (!isAgentOrWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }

      const parsed = CreateSuggestionBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const suggestion = createSuggestion(
        parsed.data,
        sessionStore.snapshot().document ?? undefined,
      );
      sessionStore.addSuggestion(suggestion);
      return { suggestion };
    },
    { body: CreateSuggestionBodySchema },
  )
  .patch(
    "/suggestions/:id/status",
    ({ body, params, request, set }) => {
      if (!isAgentOrWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }

      const parsed = UpdateSuggestionStatusBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const found = findSuggestion(sessionStore.getSuggestions(), params.id);
      if (isErr(found)) {
        set.status = 404;
        return suggestionDomainError(found.error);
      }

      if (parsed.data.status === "accepted" && !sessionStore.snapshot().document) {
        set.status = 403;
        return { error: "No Document is open", code: "DocumentNotOpen" };
      }

      const updated = setSuggestionStatus(found.value, parsed.data.status);
      sessionStore.suggestionStatusChanged(updated);
      return { suggestion: updated };
    },
    { body: UpdateSuggestionStatusBodySchema },
  )
  .post(
    "/dialogs/pick",
    async ({ body, set }) => {
      const parsed = PickFileBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const result = await pickNativePath(parsed.data);
      if (isErr(result)) {
        set.status = 500;
        return { error: result.error.message, code: result.error._tag };
      }

      return { path: result.value };
    },
    { body: PickFileBodySchema },
  )
  // A Document's links out to the web: the webview must not follow them in
  // place, so the main process hands them to the OS instead.
  .post(
    "/system/open-url",
    async ({ body, request, set }) => {
      if (!isWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }

      const parsed = OpenExternalBodySchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: parsed.error.message, code: "ValidationError" };
      }

      const result = await openExternalUrl(parsed.data.url);
      if (isErr(result)) {
        set.status = match(result.error._tag)
          .with("ExternalSchemeRejected", () => 400)
          .with("ExternalOpenFailed", () => 500)
          .exhaustive();
        return {
          error: match(result.error)
            .with({ _tag: "ExternalSchemeRejected" }, ({ url }) => `Refused to open ${url}`)
            .with({ _tag: "ExternalOpenFailed" }, ({ message }) => message)
            .exhaustive(),
          code: result.error._tag,
        };
      }

      return { url: result.value };
    },
    { body: OpenExternalBodySchema },
  )
  .post(
    "/system/reveal",
    async ({ body, request, set }) => {
      if (!isWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }

      const result = await revealFile(body.path);
      if (isErr(result)) {
        set.status = match(result.error._tag)
          .with("RevealNotFound", () => 404)
          .with("RevealFailed", () => 500)
          .exhaustive();
        return {
          error: match(result.error)
            .with({ _tag: "RevealNotFound" }, ({ path }) => `${path} is no longer there.`)
            .with({ _tag: "RevealFailed" }, ({ message }) => message)
            .exhaustive(),
          code: result.error._tag,
        };
      }

      return { path: result.value };
    },
    { body: RevealBodySchema },
  )
  // Drafts live in the webview alone, so it reports what the window title and
  // the question before quitting need to know.
  .post(
    "/system/shell",
    ({ body, request, set }) => {
      if (!isWebviewRequest(request)) {
        set.status = 401;
        return unauthorized;
      }
      shellService.stateChanged(body);
      return { success: true };
    },
    { body: ShellStateSchema },
  )
  .get("/mcp/connection", ({ request, set }) => {
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    return {
      url: `${new URL(request.url).origin}/mcp`,
      token: sessionTokens.agentToken,
    };
  })
  .get("/mcp/clients", ({ request, set }) => {
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    const clients = getConnectedClients();
    return { clients, count: clients.length };
  })
  .get("/updates/status", ({ request, set }) => {
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    return updateService.getStatus();
  })
  .post("/updates/check", async ({ request, set }) => {
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    return await updateService.check();
  })
  .post("/updates/download", async ({ request, set }) => {
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    await updateService.download();
    return { success: true };
  })
  .post("/updates/apply", async ({ request, set }) => {
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    await updateService.apply();
    return { success: true };
  })
  .post("/mcp/connection/revoke", async ({ request, set }) => {
    if (!isWebviewRequest(request)) {
      set.status = 401;
      return unauthorized;
    }
    const origin = new URL(request.url).origin;
    const token = await revokeAgentToken();
    await writeMcpConfigFile(origin);
    return { url: `${origin}/mcp`, token };
  })
  .all("/mcp", async ({ request }) =>
    !isAgentRequest(request)
      ? new Response(JSON.stringify(unauthorized), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      : handleMcpRequest(request),
  )
  .all("/mcp/message", async ({ request }) =>
    !isAgentRequest(request)
      ? new Response(JSON.stringify(unauthorized), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      : handleMcpRequest(request),
  );

export type App = typeof app;

export { documentSession } from "./document-session.ts";
export { sessionStore } from "./session.ts";
export { shellService } from "./shell.ts";
export { updateService } from "./updates.ts";
export { loadWindowFrame, saveWindowFrame, type WindowFrame } from "./window-state.ts";

// Stable so MCP client configs (URL + persisted agent token, see auth.ts)
// keep working across restarts without the user having to reconfigure them.
// Falls back to a random port if something else is already bound to it.
const DEFAULT_PORT = Number(process.env.MDREADR_PORT) || DEFAULT_API_PORT;

async function writeMcpConfigFile(origin: string): Promise<void> {
  try {
    await ensureConfigDir();
    await writeFile(
      configFilePath("mcp.json"),
      JSON.stringify(
        {
          mcpServers: {
            mdreadr: { url: `${origin}/mcp`, token: sessionTokens.agentToken },
          },
        },
        null,
        2,
      ),
    );
  } catch (e) {
    console.error("Failed to write mcp.json", e);
  }

  try {
    const agyConfigPath = join(homeDir(), ".gemini", "antigravity-cli", "mcp_config.json");
    let agyConfig: { mcpServers?: Record<string, unknown> } = {};
    try {
      const existing = await readFile(agyConfigPath, "utf8");
      agyConfig = JSON.parse(existing);
    } catch {}

    if (!agyConfig.mcpServers) agyConfig.mcpServers = {};
    agyConfig.mcpServers.mdreadr = {
      type: "http",
      url: `${origin}/mcp`,
      headers: {
        Authorization: `Bearer ${sessionTokens.agentToken}`,
      },
    };

    await writeFile(agyConfigPath, JSON.stringify(agyConfig, null, 2));
  } catch (e) {
    console.error("Failed to write Antigravity mcp_config.json", e);
  }
}

export function startServer(port = DEFAULT_PORT): {
  port: number;
  url: string;
  webviewToken: string;
} {
  let listener: ReturnType<typeof app.listen>;
  try {
    listener = app.listen({ hostname: "127.0.0.1", port });
  } catch (e) {
    if (port === 0) throw e;
    console.error(`Port ${port} unavailable, falling back to a random port`, e);
    listener = app.listen({ hostname: "127.0.0.1", port: 0 });
  }

  const address = listener.server?.port ?? port;
  const url = `http://127.0.0.1:${address}`;

  // Write MCP discovery config for the stdio proxy / external tooling.
  // The webview token is deliberately never written to disk — see auth.ts.
  void writeMcpConfigFile(url);

  return {
    port: address,
    url,
    webviewToken: sessionTokens.webviewToken,
  };
}
