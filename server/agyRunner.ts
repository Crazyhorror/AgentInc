import { spawn } from 'node:child_process';
import path from 'node:path';
import type { AgentProfile } from '../shared/types.js';
import { extractEffortFromModelId } from '../shared/models.js';
import type { RunnerCallbacks, RunnerOutput, StructuredTurnResult } from './demoRunner.js';

const SCHEMA_PATH = path.resolve(process.cwd(), 'server/schemas/agent-turn.schema.json');

export const FALLBACK_MODELS = [
  { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
  { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
  { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
  { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)' },
  { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
  { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
  { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
  { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
  { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)' },
  { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
  { id: 'gemini-4-hydrogen-xhigh', label: 'Gemini 4 Hydrogen (XHigh)' },
  { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' },
  { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' },
  { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
  { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
  { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)' },
  { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
];

export async function checkAgyAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('agy', ['--version'], { stdio: ['ignore', 'pipe', 'pipe'] });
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

export async function listAgyModels(): Promise<Array<{ id: string; label: string }>> {
  return new Promise((resolve) => {
    const child = spawn('agy', ['models'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve(FALLBACK_MODELS);
    }, 8000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(FALLBACK_MODELS);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        resolve(FALLBACK_MODELS);
        return;
      }
      // Strip ANSI escapes & carriage-return spinner frames
      const clean = stdout
        .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')
        .split(/\r?\n/)
        .map((line) => line.replace(/^.*\r/, '').trim())
        .filter(Boolean);

      const parsed: Array<{ id: string; label: string }> = [];
      for (const line of clean) {
        const match = line.match(/^([a-z0-9._-]+)\s{2,}(.+)$/i);
        if (match) {
          parsed.push({ id: match[1].trim(), label: match[2].trim() });
        }
      }
      resolve(parsed.length > 0 ? parsed : FALLBACK_MODELS);
    });
  });
}

function coerceStructuredResult(raw: unknown, fallbackText: string): StructuredTurnResult {
  const safeFallback: StructuredTurnResult = {
    status: 'completed',
    summary: fallbackText.trim().slice(0, 600) || 'Turn completed.',
    deliverable_paths: [],
    question: null,
    proposed_tasks: [],
    messages: [],
  };

  let obj: Record<string, unknown> | null = null;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  } else if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      const match = raw.match(/\{[\s\S]*\}$/);
      if (match) {
        try {
          obj = JSON.parse(match[0]);
        } catch {
          obj = null;
        }
      }
    }
  }

  if (!obj) return safeFallback;

  const validStatuses = new Set(['completed', 'needs_input', 'blocked', 'no_op']);
  const status = validStatuses.has(String(obj.status))
    ? (String(obj.status) as StructuredTurnResult['status'])
    : 'completed';

  const summary = typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : safeFallback.summary;
  const deliverable_paths = Array.isArray(obj.deliverable_paths)
    ? obj.deliverable_paths.map(String).filter(Boolean)
    : [];

  let question: StructuredTurnResult['question'] = null;
  if (obj.question && typeof obj.question === 'object') {
    const q = obj.question as Record<string, unknown>;
    if (typeof q.text === 'string' && q.text.trim()) {
      question = {
        text: q.text.trim(),
        options: Array.isArray(q.options) ? q.options.map(String).filter(Boolean) : [],
        urgency: q.urgency === 'low' || q.urgency === 'high' ? q.urgency : 'normal',
      };
    }
  }

  const validRoles = new Set(['pm', 'engineer', 'designer', 'qa']);
  const validPriorities = new Set(['low', 'medium', 'high', 'urgent']);

  const proposed_tasks: StructuredTurnResult['proposed_tasks'] = Array.isArray(obj.proposed_tasks)
    ? obj.proposed_tasks
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .map((t) => ({
          title: String(t.title ?? '').trim(),
          description: String(t.description ?? '').trim(),
          assignee_role: validRoles.has(String(t.assignee_role))
            ? (String(t.assignee_role) as 'pm' | 'engineer' | 'designer' | 'qa')
            : 'pm',
          priority: validPriorities.has(String(t.priority))
            ? (String(t.priority) as 'low' | 'medium' | 'high' | 'urgent')
            : 'medium',
        }))
        .filter((t) => t.title.length > 0)
    : [];

  const messages: StructuredTurnResult['messages'] = Array.isArray(obj.messages)
    ? obj.messages
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m) => ({
          to_role:
            validRoles.has(String(m.to_role)) || m.to_role === 'all'
              ? (String(m.to_role) as 'pm' | 'engineer' | 'designer' | 'qa' | 'all')
              : 'all',
          content: String(m.content ?? '').trim(),
        }))
        .filter((m) => m.content.length > 0)
    : [];

  return { status, summary, deliverable_paths, question, proposed_tasks, messages };
}

export async function runAgyTurn(params: {
  agent: AgentProfile;
  prompt: string;
  workspaceDir: string;
  permissionMode: 'plan' | 'accept-edits' | 'auto';
  callbacks: RunnerCallbacks;
}): Promise<RunnerOutput> {
  const { agent, prompt, workspaceDir, permissionMode, callbacks } = params;

  const encodedEffort = extractEffortFromModelId(agent.model);
  const args: string[] = [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--json-schema',
    SCHEMA_PATH,
    '--model',
    agent.model,
    ...(encodedEffort ? ['--effort', encodedEffort] : []),
    '--mode',
    permissionMode,
    '--sandbox',
    '--disable-slash-commands',
    '--print-timeout',
    '240s',
  ];

  if (agent.conversationId && !agent.conversationId.startsWith('demo_conv_')) {
    args.push('--conversation', agent.conversationId);
  }

  return new Promise((resolve, reject) => {
    const child = spawn('agy', args, {
      cwd: workspaceDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    let buffer = '';
    let stderrText = '';
    let conversationId: string | null = agent.conversationId;
    let tokensUsed = 0;
    let rawResponseText = '';
    let structuredPayload: unknown = null;
    let resultStatus: string | null = null;

    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) return;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return;
      }

      const eventType = String(parsed.event ?? '');
      if (eventType === 'init') {
        if (typeof parsed.conversation_id === 'string') {
          conversationId = parsed.conversation_id;
          callbacks.onConversationId?.(conversationId);
        }
        callbacks.onThought?.(`Connected to Antigravity (${agent.model})`);
        return;
      }

      if (eventType === 'step_update' && parsed.step_update && typeof parsed.step_update === 'object') {
        const su = parsed.step_update as Record<string, unknown>;
        if (typeof su.conversation_id === 'string' && !conversationId) {
          conversationId = su.conversation_id;
          callbacks.onConversationId?.(conversationId);
        }

        const stepType = String(su.step_type ?? '');
        const state = String(su.state ?? '');

        if (stepType === 'tool' && state === 'ACTIVE') {
          const toolName = String(su.tool_name ?? (su.tool_info as Record<string, unknown> | undefined)?.name ?? 'tool');
          const toolParams = (su.tool_info as Record<string, unknown> | undefined)?.parameters as
            | Record<string, unknown>
            | undefined;
          let detail = '';
          if (toolParams) {
            const interesting =
              toolParams.Path ??
              toolParams.TargetFile ??
              toolParams.CommandLine ??
              toolParams.DirectoryPath ??
              toolParams.query;
            if (interesting) detail = String(interesting).slice(0, 90);
          }
          callbacks.onTool?.(toolName, detail);
        } else if (stepType === 'thinking' || stepType === 'thought') {
          const delta = String(su.text_delta ?? su.thinking_delta ?? '').trim();
          if (delta) callbacks.onThought?.(delta);
        } else if (stepType === 'agent_response') {
          const delta = String(su.text_delta ?? '');
          if (delta) {
            rawResponseText += delta;
            callbacks.onDelta?.(delta);
          }
        }
        return;
      }

      if (eventType === 'result' && parsed.result && typeof parsed.result === 'object') {
        const res = parsed.result as Record<string, unknown>;
        if (typeof res.conversation_id === 'string') {
          conversationId = res.conversation_id;
          callbacks.onConversationId?.(conversationId);
        }
        resultStatus = String(res.status ?? 'SUCCESS');
        if (typeof res.response === 'string' && res.response) {
          rawResponseText = res.response;
        }
        if (res.structured_output !== undefined) {
          structuredPayload = res.structured_output;
        }
        const usage = res.usage as Record<string, unknown> | undefined;
        if (usage && typeof usage.total_tokens === 'number') {
          tokensUsed = usage.total_tokens;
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
      reject(new Error(`Failed to spawn agy CLI: ${err.message}`));
    });

    child.on('close', (code) => {
      if (buffer.trim()) processLine(buffer);

      if (code !== 0 && !structuredPayload && resultStatus !== 'SUCCESS') {
        reject(new Error(`agy exited with code ${code}: ${stderrText.trim().slice(0, 400)}`));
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
