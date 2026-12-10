# CLI Runners, Structured Output & Models

## Runner Modes (`shared/types.ts`)
`RunnerMode = 'agy' | 'claude' | 'demo'`

| Mode | Module | CLI Binary | Session Prefix | Availability Check |
| :--- | :--- | :--- | :--- | :--- |
| `claude` | `server/claudeRunner.ts` | `claude` | `claude:<uuid>` | `claude --version` |
| `agy` | `server/agyRunner.ts` | `agy` | raw ID | `agy --version` |
| `demo` | `server/demoRunner.ts` | none | `demo_conv_...` | always available |

## Structured Turn Schema
Both live CLI runners enforce [server/schemas/agent-turn.schema.json](../server/schemas/agent-turn.schema.json) via `--json-schema`:
- `status`: `'completed' | 'needs_input' | 'blocked' | 'no_op'`
- `summary`: 1–3 sentence summary
- `deliverable_paths`: relative workspace paths created/updated
- `question`: `{ text, options, urgency }` or `null` (when `needs_input`)
- `proposed_tasks`: delegated tasks `{ title, description, assignee_id, priority }` — `assignee_id` is a teammate id from the roster in the prompt header; the orchestrator resolves unknown values by name, then work style, then falls back to the lead.
- `messages`: `{ to_id: <teammate id> | 'all', content }` (old `assignee_role` / `to_role` outputs are still accepted by `coerceStructuredResult`).

[server/turnUtils.ts](../server/turnUtils.ts) exports `AGENT_TURN_SCHEMA_PATH` and `coerceStructuredResult(raw, fallbackText)` so both `agyRunner` and `claudeRunner` parse/validate output identically.

## Claude Code CLI Runner (`server/claudeRunner.ts`)
- **Invocation:** Spawns `claude` with `cwd: workspaceDir`, `stdio: ['ignore', 'pipe', 'pipe']`, and a 240s timeout:
  - `-p <prompt>`
  - `--output-format stream-json --verbose --include-partial-messages`
  - `--json-schema <schemaJson>`
  - `--model <sonnet|opus|haiku>` and `--effort <low|medium|high|xhigh>`
  - `--permission-mode <plan|acceptEdits|auto>` (mapped from `settings.agyPermissionMode`)
  - `--permission-prompts none` (prevents non-TTY interactive hangs)
  - `--disable-slash-commands --setting-sources ""` (isolates AgentInc personas from user hooks/plugins while preserving `claude.ai` OAuth login; **do not** pass `--bare`, which disables OAuth/keychain auth)
  - `--resume <sessionId>` when `agent.conversationId` starts with `claude:` (auto-retries once without `--resume` if session was pruned).
- **Stream Events Parsed:**
  - `session_id` -> `callbacks.onConversationId('claude:' + sid)`
  - `system/init` -> `callbacks.onThought('Connected to Claude Code (...)')`
  - `stream_event` (`content_block_delta`): `thinking_delta` buffered into `onThought`, `text_delta` forwarded to `onDelta`
  - `assistant`: `tool_use` blocks (ignoring `StructuredOutput`) forwarded to `onTool(name, detail)`
  - `result`: extracts `structured_output`, `result`, `is_error`, and `usage` token totals.

## Model & Effort Normalization (`shared/models.ts`)
- `groupModelFamilies(rawModels)` collapses effort-suffixed IDs (`claude-sonnet-low`..`xhigh`) into deduplicated families (`Claude Sonnet`, `Claude Opus`, `Claude Haiku`).
- `resolveModelSelection` and `normalizeAgentModelAndEffort` guarantee `agent.model` and `agent.effort` never contradict each other.
