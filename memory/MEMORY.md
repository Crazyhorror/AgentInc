# Project Memory (`AgentInc`)

> **Read this + `AGENTS.md` at the start of every session** to restore full context with minimal tokens. Never store secrets, tokens, or personal emails in `memory/`.

## Current State (2026-12-08)
- **GitHub Origin:** `https://github.com/Crazyhorror/AgentInc` (`main` at `5170636` before docs/memory commit).
- **Primary Live Runner:** **Claude Code CLI (`claude` v2.1.302)** is installed and authenticated (`claude.ai` subscription) on this machine; `agy` CLI is **not** installed.
- **Last Verified Checks:**
  - `npm.cmd run build` (`tsc --noEmit && vite build`) — passed.
  - `runClaudeTurn()` smoke test against `company-workspace` (`plan` mode, `claude-haiku-low`) — passed with `claude:<uuid>` session ID, `Bash` tool callback, and valid `StructuredOutput`.
  - Browser UI verification on `http://localhost:5173/` — `Demo` / `Claude` / `agy` switcher, `Model Family` (`Claude Sonnet`, `Claude Opus`, `Claude Haiku`), effort buttons (`Low`/`Medium`/`High`/`XHigh`), 0 console errors, 0 failed requests.

## Environment & Machine Facts (Windows)
- **PowerShell `npm` quirk:** `npm.ps1` is blocked by Windows execution policy (`PSSecurityException`). Always invoke `npm.cmd` and `npx.cmd` in PowerShell.
- **`agy` CLI install note:** `antigravity.google/cli/install.ps1` fails/stalls here (`CRYPT_E_REVOCATION_OFFLINE` on Windows Schannel + ~270 MB binary at ~24 KB/s on `storage.googleapis.com`). Claude Code CLI is the active live runner instead.
- **Background dev server:** Stopped on server restart; start with `npm.cmd run dev` (`:3001` API/WS + `:5173` Vite).
- **Local runtime data:** `data/agentinc.sqlite` and `data/bridge-token.txt` are gitignored. `company-workspace/` may hold uncommitted agent test-run files — do not include them in code commits unless asked.

## Index
- [decisions.md](decisions.md) — Architectural & implementation decisions (ADR log).
- [session-handoff.md](session-handoff.md) — Next-session quickstart & memory update protocol.
