# AGENTS.md

> Unified context and instructions for AI agents working in **mdreadr**.  
> **This file overrides** global `alanstack` defaults where they conflict.

## 1. Project overview

**mdreadr** is a desktop markdown **Reader** with anchored **Notes** for human–agent review loops.

- **Product**: Read-only Documents; Notes are session Threads with Replies and status.
- **Domain language**: [`CONTEXT.md`](CONTEXT.md) — use those terms; do not invent synonyms.
- **Product intent**: [`PRODUCT.md`](PRODUCT.md) — users, tone, anti-references.
- **Design laws & tokens**: [`DESIGN.md`](DESIGN.md) — measure, leading, accent, hard bans. Read before touching reader styling.
- **UX spec**: [`docs/UX_DESIGN_SPEC.md`](docs/UX_DESIGN_SPEC.md) — per-surface interaction rules, tagged Shipped vs Planned.
- **Architecture**: Electrobun shell → React webview ↔ Elysia API (loopback) → domain + filesystem.
- **Runtime**: Bun only (no Node.js for execution).

Deep dives live under [`.agents/`](.agents/README.md).

## 2. Tech stack

| Layer | Choice |
|-------|--------|
| Shell | Electrobun |
| Main | Bun (`src/bun/index.ts`) — window, starts Elysia |
| API | Elysia on `127.0.0.1` + Eden Treaty client |
| Domain | Zod-first schemas + `@onrails/result` / `@onrails/pattern` / `@onrails/maybe` |
| UI | React 19, Astryx (chrome), `@styled-cva/react` + Tailwind utilities (layout), TanStack Router + Query |
| Markdown | react-markdown, remark-gfm/math, rehype-katex, mermaid, GitHub alerts |
| Webview build | Vite |
| Lint / format | Biome (strict recommended; warnings fail CI) |
| Tests | `bun:test` |

Use `Bun.file`, `Bun.$` for IO. Do not add Express, Vite for the API, or TanStack Start. Bun loads `.env` automatically — no dotenv.

## 3. Repository layout

```
packages/domain/          # Zod schemas + pure domain (no React, Elysia, FS)
packages/api/             # Elysia app, session store, document/recents IO
src/bun/index.ts          # Electrobun entry — starts API, opens window
src/webview/              # React UI (Treaty client, pages, components)
shared/constants.ts       # App name, config paths, schema version
electrobun.config.ts      # Bundles dist/ → views://mainview (Electrobun 2, Bun main process)
vite.config.ts            # Webview build; TS path aliases for @mdreadr/*
CONTEXT.md                # Domain glossary (not implementation)
```

**Boundary rules**

- Webview never reads the filesystem — all IO via Eden Treaty.
- `packages/domain` has no side effects; no imports from `api` or `webview`.
- Electrobun main bundles with **relative imports** (not `@mdreadr/*` aliases).
- Webview and tests may use `@mdreadr/domain` via Vite/tsconfig paths.

## 4. Operational commands

Use `bun` for everything.

| Command | Purpose |
|---------|---------|
| `bun run qa` | **Milestone gate** — Biome CI + typecheck + tests |
| `bun run lint` | Biome check |
| `bun run lint:fix` | Biome check --write |
| `bun run typecheck` | `bun check` |
| `bun test` | Unit tests |
| `bun run tersify:dry` | Preview `@onrails/codemod --tersify` |
| `bun run tersify` | Apply tersify refactors (then `lint:fix`) |
| `bun run dev:hmr` | Vite HMR + Electrobun |
| `bun run start` | Build webview + Electrobun dev |
| `bun run build` | Vite build + Electrobun Linux package |
| `bun run theme:build` | Compile `mdreadrTheme.ts` → static CSS/JS |
| `bun run astryx -- …` | Astryx CLI (`nvm use` first — see `.nvmrc`) |

Open a Document on launch: `bun run start -- /path/to/file.md`

**Astryx + AI**: Agent docs live in the managed Astryx block below. CLI via `bun run astryx` ([Working with AI](https://astryx.atmeta.com/docs/working-with-ai)). MCP: [`.cursor/mcp.json`](.cursor/mcp.json). After `@astryxdesign/*` bumps: `bun run astryx init --features agents --agent codex` and `bun run astryx upgrade --apply`.

**Linux**: `libayatana-appindicator-gtk3`, `zenity`; WebKit Wayland workarounds in `start` scripts. See [mdreadr-linux](.agents/skills/mdreadr-linux/SKILL.md).

See skill: [`.agents/skills/mdreadr-cli/SKILL.md`](.agents/skills/mdreadr-cli/SKILL.md)

## 5. Agent skills (read when relevant)

| Skill | Use when |
|-------|----------|
| [mdreadr-cli](.agents/skills/mdreadr-cli/SKILL.md) | Running dev/build, Electrobun, Vite, Astryx CLI |
| [mdreadr-domain](.agents/skills/mdreadr-domain/SKILL.md) | Notes, schemas, Onrails domain recipes |
| [mdreadr-api](.agents/skills/mdreadr-api/SKILL.md) | Elysia routes, Treaty, session, file IO |
| [mdreadr-ui](.agents/skills/mdreadr-ui/SKILL.md) | Astryx components, Reader layout, MarkdownView |
| [mdreadr-styling](.agents/skills/mdreadr-styling/SKILL.md) | `@styled-cva/react`, Tailwind utilities, Biome plugins |
| [mdreadr-linux](.agents/skills/mdreadr-linux/SKILL.md) | Fedora deps, Wayland/WebKit, install, launch failures |
| [mdreadr-check](.agents/skills/mdreadr-check/SKILL.md) | Verification before commit/PR |

References: [`.agents/references/RAILWAY.md`](.agents/references/RAILWAY.md), [`.agents/references/ARCHITECTURE.md`](.agents/references/ARCHITECTURE.md)

## 6. Coding standards

- **Errors**: `Result` / `ResultAsync` at IO and API boundaries; narrow with `isErr` / `isOk` (functions, not methods).
- **Unions**: `@onrails/pattern` `match` for owned tags (`NoteStatus`, `AuthorKind`, `DocumentError`).
- **Validation**: Zod at every external boundary (HTTP body, JSON files, env). Infer types with `z.infer`.
- **Type safety**: Strict TS; no `any`; no `@ts-ignore` without inline reason.
- **Throws**: Only inside `ResultAsync.fromPromise` wrappers at boundaries — not in domain logic.
- **Scope**: Minimal diffs; match neighboring code and Biome formatting (2 spaces, double quotes).
- **Security**: Never commit secrets; loopback-only API in v1.

Run `bun run qa` after every milestone before claiming done.

## 7. Testing

- Runner: `bun:test` only.
- `packages/domain/domain.test.ts` — pure domain + markdown helpers.
- `packages/api/api.test.ts` — Elysia routes via `app.handle()`.
- Colocate new specs as `*.test.ts` beside the module under test.

## 8. Git & commits

- Conventional commits with scope: `feat(ui): …`, `fix(api): …`, `chore(repo): …`
- Subject ≤ 50 chars, imperative mood.
- No AI attribution or co-author trailers.
- Do not commit unless explicitly asked.

**Scopes**: `api`, `domain`, `ui`, `shell`, `repo`

<!-- ASTRYX:START -->
Astryx v0.7.34 · 180 components
CLI: run every command as `bunx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";
  reset.css makes the page follow the OS light/dark setting. Existing app whose own colors don't follow it (no light-dark() or prefers-color-scheme): add :where(html:not([data-theme])) { color-scheme: light } after the imports, plus .dark { color-scheme: dark } if it puts .dark on <html>. A <Theme> doesn't change the app's own colors.

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then Tailwind utilities backed by tokens. No raw hex/px.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded/arbitrary value (bg-[#fff], p-[13px]) with the component or a token-backed utility.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->

### mdreadr + Astryx exceptions

- **Reader layout** uses `@styled-cva/react` for panels/prose shells — not raw `<div>` for new UI, but existing `tw.*` layout in [`layout.tsx`](src/webview/app/ui/layout.tsx) is intentional. See [mdreadr-styling](.agents/skills/mdreadr-styling/SKILL.md).
- **Markdown** uses `@astryxdesign/core/Markdown`, not generic markdown libraries.
