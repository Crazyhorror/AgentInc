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
