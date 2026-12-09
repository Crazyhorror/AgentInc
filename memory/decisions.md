# Architectural & Engineering Decisions

## 2026-12-08 — Claude Code CLI (`claude`) Runner Integration
- **Context:** Antigravity CLI (`agy`) download (~270 MB) was throttled to ~24 KB/s and blocked by Schannel CRL checks on this machine, while `claude` CLI (`2.1.302`) was installed and logged in via `claude.ai` OAuth.
- **Decision:** Added `claude` as a first-class `RunnerMode` (`'agy' | 'claude' | 'demo'`) via `server/claudeRunner.ts`.
- **Key Implementation Details:**
  - Used `--setting-sources "" --disable-slash-commands` (and **omitted** `--bare`) so AgentInc personas skip personal user hooks/skills (e.g. `superpowers`) while keeping `claude.ai` OAuth/keychain authentication working.
  - Added `--permission-prompts none` so non-interactive `-p` turns never block waiting for stdin approval.
  - Prefixed Claude session IDs with `claude:` in `AgentProfile.conversationId` so `agy`, `claude`, and `demo` sessions never collide when switching runners.
  - Extracted `AGENT_TURN_SCHEMA_PATH` and `coerceStructuredResult` into `server/turnUtils.ts` to avoid duplicating structured output coercion between `agyRunner.ts` and `claudeRunner.ts`.
  - Auto-selects `'claude'` on startup when `agy` is missing and `claude` is detected, and broadcasts a fresh `snapshot` when `runnerMode` changes so `availableModels` immediately updates in `InspectorPanel`.

## 2026-12-08 — Git Hygiene for `company-workspace/`
- **Decision:** Keep runtime agent-generated outputs in `company-workspace/` unstaged when committing application code (`server/`, `shared/`, `src/`, `docs/`, `memory/`, `AGENTS.md`).

## 2026-12-09 — Customizable Companies
- **Decision:** Teams are data. `AgentRole` became 8 *work styles* (pm, engineer, designer, qa, writer, analyst, marketer, support) that only pick desk props and output folder; job title, department and duties are free text. Templates live in `shared/company.ts`.
- **Desks:** `OfficeZone` uses `desk:<agentId>` (migration rewrites old `desk_pm` etc.). Layout: 4 desks in the main room, then an east wing in columns of 3, max 12; camera and floor widen with the wing.
- **Delegation by id:** structured output uses `assignee_id` / `to_id`; the orchestrator resolves id → name → first name → work style → lead, so model slips never drop work. The roster with ids is in every prompt header.
- **Rebuild keeps history:** `planTeam` keeps existing ids, so editing a team doesn't wipe chats/tasks; removed people's open tasks go to the lead. Rebuild is refused while anyone is working.

## 2026-12-09 — Plain-Language UI
- **Decision:** Target non-technical users. Removed skeuomorphic jargon (Dossier, Memo Feed, Brief, Bridge, Staff in-out board), moved runner/connection/demo into Settings, made direct chat a real 1:1 thread (replies are DMs to `ceo`, chat returns 409 when the person is busy instead of silently dropping).

## 2026-12-09 — Electron Desktop App
- **Decision:** Electron over Tauri — the server is Node (`node:sqlite`, CLI spawning), and Electron's own Node runs it via `ELECTRON_RUN_AS_NODE` with no separate runtime.
- **Details:** server bundled with esbuild to `dist-server/server.cjs`; UI built with `vite build --mode desktop` (Cloudflare plugin skipped, writes `dist/`); `asar: false` so the server can use `cwd`-relative `dist/` and schema; `node_modules` excluded (everything is bundled, app dir ~3 MB). Server is forked `detached` (own process group) so quitting kills in-flight `claude`/`agy` runs — found when a test quit left an `agy -p` orphan.
