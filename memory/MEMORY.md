# Project Memory (`AgentInc`)

> **Read this + `AGENTS.md` at the start of every session** to restore full context with minimal tokens. Never store secrets, tokens, or personal emails in `memory/`.

## Current State (2026-12-09)
- **Origin:** `https://github.com/Crazyhorror/AgentInc`, `main` at `332a073`; local tree was synced with GitHub, then the work below was added **uncommitted**.
- **Done (uncommitted):** custom companies (templates, 1–12 employees, hire/remove/rebuild API, per-employee desks + east-wing office layout), plain-language UI pass (top bar, side panel with per-person chat, tasks grouped by status, settings with engine choice), Electron desktop app (`electron/main.cjs`, `npm run desktop*`).
- **Verified:** `tsc --noEmit` clean; `npm run build` and `npm run build:desktop` pass; browser at `:5173` — add 5th person → desk appears in east wing, remove → back to 4; packaged `release/linux-unpacked/agentinc` starts its server, serves the UI, and leaves no processes after quit.
- **Not yet verified:** a live Claude/agy turn using the new `assignee_id`/`to_id` schema; Windows/macOS installers (only Linux unpacked was built).
- **12-person office verified (2026-12-09):** desks, meeting walk, far-wing task → hand-off → delivery all work. The camera offsets for the open side panel (`setViewOffset`) and re-fits zoom when the panel toggles or the team size changes.

## Environment & Machine Facts
- **Current machine: Linux** (Node 22, repo on a slow external drive — builds take ~1 min). Both `claude` and `agy` CLIs are in `~/.local/bin`. Electron 45 bundles Node 24 with `node:sqlite` working.
- **Dev ports:** the preview launcher sets `PORT=5173`, so the server uses `AGENTINC_PORT` (default 3001) instead of `PORT`. An old `dist/` makes the server serve stale UI — rebuild with `npm run build:desktop`.
- **Windows notes (earlier machine):** use `npm.cmd`/`npx.cmd` in PowerShell; `agy` install there failed (slow download + Schannel CRL check).
- **Runtime data:** `data/` (dev) or `~/.config/agentinc/data` (desktop) — gitignored, holds the pairing token. `company-workspace/` may hold uncommitted agent outputs — don't commit unless asked. Desktop test runs created `~/.config/agentinc` and `~/Documents/AgentInc`.

## Index
- [decisions.md](decisions.md) — Architectural & implementation decisions (ADR log).
- [session-handoff.md](session-handoff.md) — Next-session quickstart & memory update protocol.
