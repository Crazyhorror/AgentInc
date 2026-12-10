import fs from 'node:fs';
import path from 'node:path';
import type { AgentProfile, AgentRole, TaskItem, TaskPriority } from '../shared/types.js';
import { WORK_STYLES } from '../shared/company.js';

export interface StructuredTurnResult {
  status: 'completed' | 'needs_input' | 'blocked' | 'no_op';
  summary: string;
  deliverable_paths: string[];
  question: {
    text: string;
    options: string[];
    urgency: 'low' | 'normal' | 'high';
  } | null;
  proposed_tasks: Array<{
    title: string;
    description: string;
    /** Teammate id from the roster; unknown ids fall back to the lead. */
    assignee_id: string;
    priority: TaskPriority;
  }>;
  messages: Array<{
    /** Teammate id, or 'all' for the team channel. */
    to_id: string;
    content: string;
  }>;
}

export interface RunnerCallbacks {
  onConversationId?: (conversationId: string) => void;
  onThought?: (text: string) => void;
  onTool?: (toolName: string, detail?: string) => void;
  onDelta?: (text: string) => void;
}

export interface RunnerOutput {
  conversationId: string | null;
  tokensUsed: number;
  structured: StructuredTurnResult;
  rawText: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runDemoTurn(params: {
  agent: AgentProfile;
  task: TaskItem | null;
  prompt: string;
  workspaceDir: string;
  isResume?: boolean;
  ceoAnswer?: string;
  isStandup?: boolean;
  isHeartbeat?: boolean;
  team: AgentProfile[];
  mission: string;
  callbacks: RunnerCallbacks;
}): Promise<RunnerOutput> {
  const { agent, task, workspaceDir, isResume, ceoAnswer, isStandup, isHeartbeat, team, mission, callbacks } = params;
  const convId = agent.conversationId ?? `demo_conv_${agent.id}_${Date.now()}`;
  callbacks.onConversationId?.(convId);

  const emitThought = async (text: string, delay = 900) => {
    callbacks.onThought?.(text);
    await sleep(delay);
  };

  const emitTool = async (tool: string, detail: string, delay = 1100) => {
    callbacks.onTool?.(tool, detail);
    await sleep(delay);
  };

  const teammates = team.filter((a) => a.id !== agent.id);
  const firstName = (a: AgentProfile) => a.name.split(' ')[0];

  if (isHeartbeat) {
    await emitThought(`Looking over the board and workspace as ${agent.title}...`, 1200);
    await emitTool('list_dir', 'Checking the workspace', 900);

    const pick = HEARTBEAT_IDEAS[agent.role];
    const structured: StructuredTurnResult = {
      status: 'completed',
      summary: `Check-in done. Suggested "${pick.title}".`,
      deliverable_paths: [],
      question: null,
      proposed_tasks: [{ title: pick.title, description: pick.desc, assignee_id: agent.id, priority: 'medium' }],
      messages: [{ to_id: 'all', content: pick.msg }],
    };
    callbacks.onDelta?.(structured.summary);
    return { conversationId: convId, tokensUsed: 640, structured, rawText: JSON.stringify(structured) };
  }

  if (isStandup) {
    await emitThought('Reviewing the mission, workspace files and open tasks...', 1300);
    await emitTool('list_dir', 'Inspecting workspace deliverables', 1000);
    await emitThought('Deciding what each person should focus on today...', 1200);

    const picks = teammates.slice(0, 3);
    const structured: StructuredTurnResult = {
      status: 'completed',
      summary: `Morning meeting done. Gave ${picks.length || 'no'} teammate${picks.length === 1 ? '' : 's'} a focus for today.`,
      deliverable_paths: [],
      question: null,
      proposed_tasks: picks.map((p, i) => ({
        title: STANDUP_IDEAS[p.role],
        description: `Move the mission forward: ${mission}`,
        assignee_id: p.id,
        priority: i === 0 ? 'high' : 'medium',
      })),
      messages: [
        {
          to_id: 'all',
          content:
            picks.length > 0
              ? `Today: ${picks.map((p) => `${firstName(p)} — ${STANDUP_IDEAS[p.role].toLowerCase()}`).join('; ')}.`
              : 'Nothing new to hand out today — I will keep going on my own list.',
        },
      ],
    };
    callbacks.onDelta?.(structured.summary);
    return { conversationId: convId, tokensUsed: 1120, structured, rawText: JSON.stringify(structured) };
  }

  // Regular task or direct chat execution
  const title = task?.title ?? 'Request from the CEO';
  await emitThought(`Reading "${title}" and checking what is already in the workspace...`, 1100);
  await emitTool('view_file', 'Reading the project files', 1100);

  // First pass on a manager/designer task: ask the CEO a decision question to show the hand-raise flow.
  if (!isResume && task && (agent.role === 'designer' || agent.role === 'pm') && !task.resultSummary) {
    const lower = title.toLowerCase();
    const shouldAsk =
      agent.role === 'designer'
        ? /design|wireframe|brand|logo|visual/.test(lower)
        : /prd|spec|plan|brief|roadmap/.test(lower);

    if (shouldAsk) {
      await emitThought('This needs a decision from the CEO before I finish...', 1000);
      const q =
        agent.role === 'designer'
          ? {
              text: `Before I finish "${title}", which look should we go with?`,
              options: ['Warm and friendly', 'Dark and focused', 'Clean and minimal'],
              urgency: 'normal' as const,
            }
          : {
              text: `For "${title}", what matters most for the first version?`,
              options: ['Ship something small quickly', 'Cover the most important customer need well', 'Explore options before committing'],
              urgency: 'high' as const,
            };

      const structured: StructuredTurnResult = {
        status: 'needs_input',
        summary: `Drafted an outline for "${title}" and need your call before finishing.`,
        deliverable_paths: [],
        question: q,
        proposed_tasks: [],
        messages: [{ to_id: 'all', content: `Checking with the CEO before I finish "${title}".` }],
      };
      callbacks.onDelta?.(q.text);
      return { conversationId: convId, tokensUsed: 890, structured, rawText: JSON.stringify(structured) };
    }
  }

  if (isResume && ceoAnswer) {
    await emitThought(`CEO decided: "${ceoAnswer}". Working that in now.`, 1100);
  }

  await emitTool('write_to_file', `Writing the deliverable for ${title}`, 1400);
  const relFile = writeDemoDeliverable(workspaceDir, agent, title, mission, ceoAnswer);
  await emitTool('run_command', 'Double-checking the result', 1000);

  // Hand off to the next person on the roster; ask a reviewer to check first-level work.
  const nextUp = teammates.length > 0 ? team[(team.findIndex((a) => a.id === agent.id) + 1) % team.length] : null;
  const reviewer = teammates.find((a) => a.role === 'qa');
  const structured: StructuredTurnResult = {
    status: 'completed',
    summary: `Finished "${title}"${ceoAnswer ? ` going with "${ceoAnswer}"` : ''} and saved it to ${relFile}.`,
    deliverable_paths: [relFile],
    question: null,
    proposed_tasks:
      reviewer && (task?.depth ?? 0) < 1
        ? [
            {
              title: `Review: ${title}`,
              description: `Check ${relFile} for mistakes and gaps, and list anything that needs fixing.`,
              assignee_id: reviewer.id,
              priority: 'medium',
            },
          ]
        : [],
    messages: nextUp
      ? [{ to_id: nextUp.id, content: `@${firstName(nextUp)} "${title}" is done — it's in ${relFile} if it helps your work.` }]
      : [],
  };

  callbacks.onDelta?.(structured.summary);
  return { conversationId: convId, tokensUsed: 1480, structured, rawText: JSON.stringify(structured) };
}

const HEARTBEAT_IDEAS: Record<AgentRole, { title: string; desc: string; msg: string }> = {
  pm: { title: 'Write down how we measure success', desc: 'List 3–5 simple success measures in docs/success-measures.md.', msg: 'We have no success measures yet — adding a task for that.' },
  engineer: { title: 'Small quality-of-life fix', desc: 'Find one rough edge in what we have built and fix it.', msg: 'Spotted a quick improvement in our build — on it.' },
  designer: { title: 'Polish pass on visuals', desc: 'Review existing visuals for consistency and note fixes in design/polish.md.', msg: 'Adding a polish pass so everything looks consistent.' },
  qa: { title: 'Check recent deliverables', desc: 'Review the latest files for mistakes and list fixes in review/checks.md.', msg: 'Scheduling a check of our latest work.' },
  writer: { title: 'Tidy up our written content', desc: 'Re-read recent copy for clarity and tone; save edits in content/.', msg: 'Going to tighten up our recent writing.' },
  analyst: { title: 'Quick competitor scan', desc: 'Summarise three comparable offerings in research/competitors.md.', msg: 'Adding a quick look at what others are doing.' },
  marketer: { title: 'Draft next week’s posts', desc: 'Write five social posts in marketing/posts.md.', msg: 'Queuing up next week’s posts.' },
  support: { title: 'Update the FAQ', desc: 'Collect common questions and answers in operations/faq.md.', msg: 'Refreshing the FAQ with recent questions.' },
};

const STANDUP_IDEAS: Record<AgentRole, string> = {
  pm: 'Update the plan and priorities',
  engineer: 'Build the next working piece',
  designer: 'Design the next screen or visual',
  qa: 'Review what was delivered yesterday',
  writer: 'Draft the next piece of writing',
  analyst: 'Research the open questions',
  marketer: 'Plan the next promotion',
  support: 'Clear the support and admin queue',
};

function writeDemoDeliverable(
  workspaceDir: string,
  agent: AgentProfile,
  title: string,
  mission: string,
  ceoAnswer?: string
): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42);
  const folder = WORK_STYLES[agent.role].folder;
  const ext = agent.role === 'engineer' && title.toLowerCase().includes('prototype') ? 'html' : 'md';
  const relPath = `${folder}/${slug || 'deliverable'}.${ext}`;
  const fullPath = path.join(workspaceDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });

  const now = new Date().toISOString();
  if (ext === 'html') {
    fs.writeFileSync(
      fullPath,
      `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${title.replace(/[<&]/g, '')}</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 2rem; width: 360px; box-shadow: 0 20px 40px rgba(0,0,0,.35); }
    .timer { font-size: 3rem; font-weight: 700; text-align: center; margin: 1rem 0; color: #38bdf8; }
    button { width: 100%; padding: .75rem; border: 0; border-radius: 10px; background: #0284c7; color: #fff; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <main class="card">
    <h1>${title.replace(/[<&]/g, '')}</h1>
    <p>Authored by ${agent.name} (${agent.title})</p>
    <div class="timer" id="t">25:00</div>
    <button id="btn">Start Focus Session</button>
  </main>
  <script>
    let s = 1500, id = null;
    const t = document.getElementById('t'), b = document.getElementById('btn');
    b.onclick = () => {
      if (id) { clearInterval(id); id = null; b.textContent = 'Resume Focus'; return; }
      b.textContent = 'Pause';
      id = setInterval(() => {
        if (s <= 0) { clearInterval(id); id = null; return; }
        s--; t.textContent = String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0');
      }, 1000);
    };
  </script>
</body>
</html>
`,
      'utf8'
    );
  } else {
    fs.writeFileSync(
      fullPath,
      `# ${title}

- **Author:** ${agent.name} (${agent.title})
- **Updated:** ${now}
${ceoAnswer ? `- **CEO Direction Applied:** ${ceoAnswer}\n` : ''}
## Overview
This is a sample deliverable from Demo mode, written toward our mission:

> ${mission}

Switch to Claude in Settings to have ${agent.name} do the real work.
`,
      'utf8'
    );
  }
  return relPath;
}
