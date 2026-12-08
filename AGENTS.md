# AGENTS.md — AgentInc Session Quickstart

> **Token-saving rule for new sessions:** Read this file + `memory/MEMORY.md` first. Only read `docs/*` or source files relevant to the subsystem you are changing.

## 1. Project Overview
**AgentInc** is a local-first + Cloudflare-hostable 3D autonomous AI startup office (4 agents: **Maya Chen** PM, **Liam Brooks** Engineer, **Sofia Rossi** Designer, **Noah Kim** QA).
- **Frontend:** React 19, TypeScript 5.8, React Three Fiber (`@react-three/fiber` + `@react-three/drei` + `three`), Zustand, Vite 7 + `@cloudflare/vite-plugin`.
- **Backend / Companion Bridge:** Express 5 (`127.0.0.1:3001`), `ws` WebSocket (`/ws`), Node built-in `node:sqlite` (`data/agentinc.sqlite`), spawning local CLI runners (`claude` or `agy`) or falling back to `demoRunner`.

## 2. Commands (Windows PowerShell Note)
PowerShell script execution policy may block `npm.ps1` — use `npm.cmd` / `npx.cmd` on Windows.
- `npm.cmd run dev` — Run Express bridge (`:3001`, `tsx watch`) + Vite client (`:5173`, proxies `/api` & `/ws`).
- `npm.cmd run bridge` — Run only the local companion bridge (`tsx server/index.ts`).
- `npm.cmd run build` — Typecheck (`tsc --noEmit`) + production build (`vite build` -> `.cloudflare/output/...`).
- `npm.cmd run cf:build` / `npm.cmd run deploy` — Cloudflare Workers build & deploy (`cloudflare.config.ts`).

## 3. Repository Map
- `shared/types.ts` — Canonical types (`RunnerMode`, `AgentProfile`, `TaskItem`, `CompanySettings`, `CompanySnapshot`, `ServerWsMessage`).
- `shared/models.ts` — Model family grouping (`groupModelFamilies`, `resolveModelSelection`, `normalizeAgentModelAndEffort`).
- `shared/fileTypes.ts` — Workspace file kind & MIME classification.
- `server/index.ts` — Express + WebSocket server, CORS/PNA headers, pairing-token auth for remote origins, static `dist/` fallback.
- `server/orchestrator.ts` — `CompanyOrchestrator`: agent turn lifecycle, task dispatch, standups, proactive heartbeats, showcase choreography, workspace file APIs.
- `server/db.ts` — `CompanyStore` (`data/agentinc.sqlite`): settings, agents, tasks, questions, messages, activities, deliveries.
- `server/claudeRunner.ts` — Claude Code CLI (`claude`) runner (`CLAUDE_MODELS`, `checkClaudeAvailable`, `runClaudeTurn`).
- `server/agyRunner.ts` — Antigravity CLI (`agy`) runner (`FALLBACK_MODELS`, `checkAgyAvailable`, `listAgyModels`, `runAgyTurn`).
- `server/demoRunner.ts` — Instant simulated runner (`runDemoTurn`).
- `server/turnUtils.ts` — Shared `AGENT_TURN_SCHEMA_PATH` and `coerceStructuredResult`.
- `server/schemas/agent-turn.schema.json` — Strict JSON Schema enforced via `--json-schema` for CLI turns.
- `src/store/useCompanyStore.ts` — Zustand store managing bridge vs Browser Sandbox mode, WebSocket sync, and actions.
- `src/store/localDemoEngine.ts` — Full client-side Browser Sandbox engine when no local bridge is connected.
- `src/office/` — 3D isometric office (`OfficeScene.tsx`, `OfficeEnvironment.tsx`, `AgentCharacter.tsx`, `navigation.ts`).
- `src/components/` — Top bar (`TopBar.tsx`), right clipboard (`InspectorPanel.tsx`), team roster (`TeamDock.tsx`), modals (`CompanyModals.tsx`, `WorkspaceSetupModal.tsx`, `FileShelfModal.tsx`), 3D folder viewer (`InteractiveFolder3D.tsx`), delivery banner (`DeliveryHandoffBanner.tsx`).

## 4. Critical Invariants & Guardrails
1. **Three Runner Modes (`'claude' | 'agy' | 'demo'`):**
   - `conversationId` namespaces sessions: `claude:<uuid>` for Claude Code, `demo_conv_...` for Demo, raw ID for `agy`. Never pass one runner's ID to another CLI.
   - `agyPermissionMode` (`'plan' | 'accept-edits' | 'auto'`) is shared across CLI runners (`claudeRunner` maps `'accept-edits'` -> `'acceptEdits'`).
   - Keep `availableModels` and `(agent.model, agent.effort)` normalized via `normalizeAgentModelAndEffort`.
2. **Browser Sandbox Parity:** Static deployments on Cloudflare Workers run without a backend. Changes to `CompanySnapshot` or `RunnerMode` must keep `src/store/localDemoEngine.ts` and `src/store/useCompanyStore.ts` working offline.
3. **Security & Workspace Boundaries:**
   - Never expose `data/bridge-token.txt` or bypass `isLocalDevOrigin` / `safeTokenEqual` in `server/index.ts`.
   - Workspace file reads/writes must remain confined via `resolveWorkspaceFilePath`.
   - `company-workspace/` is the default runtime target directory; do not commit runtime artifacts generated inside `company-workspace/` unless explicitly requested.
4. **Update Memory:** At the end of any meaningful task, update `memory/MEMORY.md` and append major architectural choices to `memory/decisions.md`.

## 5. Deep-Dive Docs & Memory
- `memory/MEMORY.md` — Active state, environment quirks, verified facts (read every session).
- `memory/decisions.md` — Architectural decision log.
- `memory/session-handoff.md` — Next-session checklist & update protocol.
- `docs/architecture.md` — System data flow, bridge auth, SQLite schema, sandbox mode.
- `docs/runners-and-models.md` — CLI runners (`claude`, `agy`, `demo`), streaming events, structured schema.
- `docs/api-and-frontend.md` — REST/WS endpoints, 3D office zones, HUD components.
