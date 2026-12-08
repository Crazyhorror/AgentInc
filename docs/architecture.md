# AgentInc Architecture

## Dual Deployment Topology
AgentInc supports two modes using the same React + Three.js UI:

1. **Local Bridge Mode (`npm.cmd run dev` or `npm.cmd run bridge`):**
   - Vite client (`http://localhost:5173`) proxies `/api` and `/ws` to Express (`http://127.0.0.1:3001`) as configured in [vite.config.ts](../vite.config.ts).
   - If `dist/` exists, [server/index.ts](../server/index.ts) can also serve the built SPA directly on `:3001`.
   - A hosted Cloudflare Workers frontend (`cloudflare.config.ts`) can also connect to a user's local bridge using CORS + Chrome Private Network Access (`Access-Control-Allow-Private-Network: true`) and the per-machine pairing token stored in `data/bridge-token.txt` (overridable via `BRIDGE_TOKEN`).
   - Localhost origins (`isLocalDevOrigin`) are allowed without a pairing token; non-local origins must provide `Authorization: Bearer <token>`, `X-AgentInc-Token`, or `?token=` validated with `crypto.timingSafeEqual`.

2. **Browser Sandbox Mode (`src/store/localDemoEngine.ts`):**
   - When no local bridge is reachable (e.g. a visitor opening the hosted Cloudflare Workers URL), `useCompanyStore` falls back to `enterSandboxMode()`, using virtual workspace files (`INITIAL_VIRTUAL_FILES`) or browser-mounted local files (`browserLocalFiles`) and running `runLocalSandboxTurn`.

## Backend Runtime & Persistence
- **`CompanyStore` ([server/db.ts](../server/db.ts)):**
  - Uses Node's built-in `node:sqlite` (`DatabaseSync`) with WAL mode at `data/agentinc.sqlite`.
  - Tables: `settings`, `agents`, `tasks`, `questions`, `messages`, `activities`, `deliveries`.
  - Seeds 4 agents (`pm`, `engineer`, `designer`, `qa`), starter tasks, and default settings on first boot.
- **`CompanyOrchestrator` ([server/orchestrator.ts](../server/orchestrator.ts)):**
  - Startup (`init()`): checks `agy` and `claude` CLI availability in parallel, selects effective `runnerMode` (`agy` -> fallback to `claude` if installed, else `demo`), loads `availableModels`, normalizes agent model/effort pairs, and starts heartbeat + daily standup schedulers.
  - Turn Lifecycle (`runAndApplyTurn`): streams `thought`, `tool`, `delta`, `done`, `error` events over WebSocket (`agent_stream`), updates `agent_updated` states (`TASK_RECEIVED` -> `THINKING`/`WORKING` -> `DELIVERING`/`HAS_QUESTION`/`TASK_FINISHED` -> `IDLE`), records deliverables (`work_delivered`), creates delegated tasks (`proposed_tasks` up to `maxDelegationDepth`), and posts team messages (`message_created`).

## State Synchronization
1. Client connects to `/ws` -> server immediately sends `{ type: 'snapshot', payload: CompanySnapshot }`.
2. Mutations go over REST (`/api/...`) and trigger live WebSocket broadcasts (`agent_updated`, `task_updated`, `question_created`, `question_answered`, `message_created`, `activity`, `settings_updated`, `workspace_updated`, `work_delivered`, `agent_stream`).
3. Switching `runnerMode` in `updateSettings()` re-syncs `availableModels` and broadcasts a fresh `snapshot` so the UI model selector updates immediately.
