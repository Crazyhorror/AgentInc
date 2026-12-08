# Session Handoff & Memory Protocol

## Starting a New Session (Low-Token Workflow)
1. Read `AGENTS.md` and `memory/MEMORY.md` first (do not bulk-read `src/` or `server/` up front).
2. Read only the relevant doc in `docs/` (`architecture.md`, `runners-and-models.md`, or `api-and-frontend.md`) if needed, then `rg -n` to jump directly to symbols.
3. On Windows PowerShell, use `npm.cmd` / `npx.cmd` instead of `npm` / `npx`.
4. To run the app: `npm.cmd run dev` (starts `:3001` bridge + `:5173` Vite UI).

## Updating Memory Before Ending a Session
- **Update `memory/MEMORY.md`:** Refresh "Current State" (latest commit/branch, what works, what is broken or pending, whether dev server/tests ran).
- **Append to `memory/decisions.md`:** Record non-obvious architectural choices, trade-offs, CLI flags, or schema changes so future sessions don't re-investigate them.
- **Security rule:** Never write secrets, `bridge-token.txt` values, API keys, or personal account emails into `memory/`, `docs/`, or `AGENTS.md`.
