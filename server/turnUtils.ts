import path from 'node:path';
import type { StructuredTurnResult } from './demoRunner.js';

export const AGENT_TURN_SCHEMA_PATH = path.resolve(
  process.cwd(),
  'server/schemas/agent-turn.schema.json'
);

export function coerceStructuredResult(raw: unknown, fallbackText: string): StructuredTurnResult {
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

  const summary =
    typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : safeFallback.summary;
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
