import { spawn } from 'node:child_process';
import fs from 'node:fs';
import type { AgentProfile, EffortLevel } from '../shared/types.js';
import { extractEffortFromModelId } from '../shared/models.js';
import type { RunnerCallbacks, RunnerOutput } from './demoRunner.js';
import { AGENT_TURN_SCHEMA_PATH, coerceStructuredResult } from './turnUtils.js';

const CLAUDE_SESSION_PREFIX = 'claude:';
const TURN_TIMEOUT_MS = 240_000;

export const CLAUDE_MODELS = [
  { id: 'claude-sonnet-low', label: 'Claude Sonnet (Low)' },
  { id: 'claude-sonnet-medium', label: 'Claude Sonnet (Medium)' },
  { id: 'claude-sonnet-high', label: 'Claude Sonnet (High)' },
  { id: 'claude-sonnet-xhigh', label: 'Claude Sonnet (XHigh)' },
  { id: 'claude-opus-low', label: 'Claude Opus (Low)' },
  { id: 'claude-opus-medium', label: 'Claude Opus (Medium)' },
  { id: 'claude-opus-high', label: 'Claude Opus (High)' },
  { id: 'claude-opus-xhigh', label: 'Claude Opus (XHigh)' },
  { id: 'claude-haiku-low', label: 'Claude Haiku (Low)' },
  { id: 'claude-haiku-medium', label: 'Claude Haiku (Medium)' },
  { id: 'claude-haiku-high', label: 'Claude Haiku (High)' },
];

let cachedSchemaJson: string | null = null;
function getAgentTurnSchemaJson(): string {
  if (!cachedSchemaJson) {
    cachedSchemaJson = fs.readFileSync(AGENT_TURN_SCHEMA_PATH, 'utf8');
  }
  return cachedSchemaJson;
}

export function resolveClaudeModelAndEffort(
  modelId: string,
  effort: EffortLevel
): { cliModel: 'sonnet' | 'opus' | 'haiku'; effort: EffortLevel } {
  const lower = modelId.toLowerCase();
  const cliModel: 'sonnet' | 'opus' | 'haiku' = lower.includes('opus')
    ? 'opus'
    : lower.includes('haiku')
      ? 'haiku'
      : 'sonnet';
  const resolvedEffort: EffortLevel = extractEffortFromModelId(modelId) ?? effort ?? 'medium';
  return { cliModel, effort: resolvedEffort };
}

function mapPermissionMode(
  mode: 'plan' | 'accept-edits' | 'auto'
): 'plan' | 'acceptEdits' | 'auto' {
  if (mode === 'plan') return 'plan';
  if (mode === 'auto') return 'auto';
  return 'acceptEdits';
}

function extractToolDetail(input: Record<string, unknown> | undefined): string {
  if (!input) return '';
  const candidate =
    input.file_path ??
    input.path ??
    input.command ??
    input.pattern ??
    input.query ??
    input.url ??
    input.description;
  return candidate ? String(candidate).slice(0, 90) : '';
}

export async function checkClaudeAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('claude', ['--version'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      child.kill();
      resolve(false);
    }, 4000);
    child.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

async function runClaudeAttempt(params: {
  agent: AgentProfile;
  prompt: string;
  workspaceDir: string;
  permissionMode: 'plan' | 'accept-edits' | 'auto';
  callbacks: RunnerCallbacks;
  resumeSessionId: string | null;
}): Promise<RunnerOutput> {
  const { agent, prompt, workspaceDir, permissionMode, callbacks, resumeSessionId } = params;
  const { cliModel, effort } = resolveClaudeModelAndEffort(agent.model, agent.effort);

  const args: string[] = [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--json-schema',
    getAgentTurnSchemaJson(),
    '--model',
    cliModel,
    '--effort',
    effort,
    '--permission-mode',
    mapPermissionMode(permissionMode),
    '--permission-prompts',
    'none',
    '--disable-slash-commands',
    '--setting-sources',
    '',
  ];

  if (resumeSessionId) {
    args.push('--resume', resumeSessionId);
  }

  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      cwd: workspaceDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    let buffer = '';
    let stderrText = '';
    let conversationId: string | null = resumeSessionId
      ? `${CLAUDE_SESSION_PREFIX}${resumeSessionId}`
      : null;
    let tokensUsed = 0;
    let rawResponseText = '';
    let structuredPayload: unknown = null;
    let isErrorResult = false;
    let resultErrorMsg = '';
    let thoughtBuffer = '';
    let timedOut = false;

    const flushThought = () => {
      const cleaned = thoughtBuffer.trim();
      thoughtBuffer = '';
      if (cleaned) callbacks.onThought?.(cleaned);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, TURN_TIMEOUT_MS);

    const recordSessionId = (sid: unknown) => {
      if (typeof sid === 'string' && sid.trim()) {
        const tagged = `${CLAUDE_SESSION_PREFIX}${sid.trim()}`;
        if (conversationId !== tagged) {
          conversationId = tagged;
          callbacks.onConversationId?.(tagged);
        }
      }
    };

    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) return;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return;
      }

      recordSessionId(parsed.session_id);
      const eventType = String(parsed.type ?? '');

      if (eventType === 'system' && parsed.subtype === 'init') {
        callbacks.onThought?.(`Connected to Claude Code (${cliModel})`);
        return;
      }

      if (eventType === 'stream_event' && parsed.event && typeof parsed.event === 'object') {
        const ev = parsed.event as Record<string, unknown>;
        if (ev.type === 'content_block_delta' && ev.delta && typeof ev.delta === 'object') {
          const delta = ev.delta as Record<string, unknown>;
          if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
            thoughtBuffer += delta.thinking;
            if (thoughtBuffer.length >= 80 || thoughtBuffer.includes('\n')) {
              flushThought();
            }
          } else if (delta.type === 'text_delta' && typeof delta.text === 'string') {
            flushThought();
            rawResponseText += delta.text;
            callbacks.onDelta?.(delta.text);
          }
        } else if (ev.type === 'content_block_stop') {
          flushThought();
        }
        return;
      }

      if (eventType === 'assistant' && parsed.message && typeof parsed.message === 'object') {
        const msg = parsed.message as Record<string, unknown>;
        const content = Array.isArray(msg.content) ? msg.content : [];
        for (const item of content) {
          if (!item || typeof item !== 'object') continue;
          const block = item as Record<string, unknown>;
          if (block.type === 'tool_use') {
            const name = String(block.name ?? 'tool');
            if (name === 'StructuredOutput') continue;
            flushThought();
            const input =
              block.input && typeof block.input === 'object'
                ? (block.input as Record<string, unknown>)
                : undefined;
            callbacks.onTool?.(name, extractToolDetail(input));
          }
        }
        return;
      }

      if (eventType === 'result') {
        flushThought();
        isErrorResult = Boolean(parsed.is_error);
        if (typeof parsed.result === 'string' && parsed.result) {
          if (isErrorResult) resultErrorMsg = parsed.result;
          else rawResponseText = parsed.result;
        }
        if (Array.isArray(parsed.errors) && parsed.errors.length > 0 && !resultErrorMsg) {
          resultErrorMsg = parsed.errors.map(String).join('; ');
        }
        if (parsed.structured_output !== undefined) {
          structuredPayload = parsed.structured_output;
        }
        const usage = parsed.usage as Record<string, unknown> | undefined;
        if (usage) {
          const input = Number(usage.input_tokens ?? 0);
          const output = Number(usage.output_tokens ?? 0);
          const cacheCreate = Number(usage.cache_creation_input_tokens ?? 0);
          const cacheRead = Number(usage.cache_read_input_tokens ?? 0);
          tokensUsed = input + output + cacheCreate + cacheRead;
        }
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      let nl = buffer.indexOf('\n');
      while (nl !== -1) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        processLine(line);
        nl = buffer.indexOf('\n');
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrText += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to spawn claude CLI: ${err.message}`));
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (buffer.trim()) processLine(buffer);
      flushThought();

      if (timedOut) {
        reject(new Error(`Claude Code CLI timed out after ${TURN_TIMEOUT_MS / 1000}s`));
        return;
      }

      if ((code !== 0 || isErrorResult) && !structuredPayload) {
        const detail = (resultErrorMsg || stderrText).trim().slice(0, 400);
        reject(new Error(`claude exited with code ${code}: ${detail || 'Unknown CLI error'}`));
        return;
      }

      const structured = coerceStructuredResult(structuredPayload ?? rawResponseText, rawResponseText);
      resolve({
        conversationId,
        tokensUsed,
        structured,
        rawText: rawResponseText,
      });
    });
  });
}

export async function runClaudeTurn(params: {
  agent: AgentProfile;
  prompt: string;
  workspaceDir: string;
  permissionMode: 'plan' | 'accept-edits' | 'auto';
  callbacks: RunnerCallbacks;
}): Promise<RunnerOutput> {
  const { agent } = params;
  const resumeSessionId =
    agent.conversationId && agent.conversationId.startsWith(CLAUDE_SESSION_PREFIX)
      ? agent.conversationId.slice(CLAUDE_SESSION_PREFIX.length)
      : null;

  try {
    return await runClaudeAttempt({ ...params, resumeSessionId });
  } catch (err) {
    // If resuming a stale/pruned Claude session fails, retry once with a fresh session
    if (resumeSessionId) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/no conversation|session.*not found|invalid.*session/i.test(msg)) {
        return await runClaudeAttempt({ ...params, resumeSessionId: null });
      }
    }
    throw err;
  }
}
