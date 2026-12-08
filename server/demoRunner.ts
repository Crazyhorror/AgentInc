import fs from 'node:fs';
import path from 'node:path';
import type { AgentProfile, AgentRole, TaskItem, TaskPriority } from '../shared/types.js';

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
    assignee_role: AgentRole;
    priority: TaskPriority;
  }>;
  messages: Array<{
    to_role: AgentRole | 'all';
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
  callbacks: RunnerCallbacks;
}): Promise<RunnerOutput> {
  const { agent, task, workspaceDir, isResume, ceoAnswer, isStandup, isHeartbeat, callbacks } = params;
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

  if (isHeartbeat) {
    await emitThought(`Scanning ${agent.title} backlog and workspace signals...`, 1200);
    await emitTool('list_dir', 'Checking company-workspace/', 900);

    const roleProposals: Record<AgentRole, { title: string; desc: string; target: AgentRole; msg: string }> = {
      pm: {
        title: 'Define Weekly KPI Telemetry Spec',
        desc: 'Document activation, focus-session completion, and retention events in docs/kpis.md.',
        target: 'pm',
        msg: 'Noticed we do not have success metrics tracked yet — adding a lightweight KPI spec task to the board.',
      },
      engineer: {
        title: 'Add Keyboard Shortcuts & Focus Timer State',
        desc: 'Implement Spacebar start/pause and persistent localStorage state in app/index.html.',
        target: 'engineer',
        msg: 'Proactively spotted a quick UX win: adding keyboard shortcuts for the focus timer.',
      },
      designer: {
        title: 'Design Empty-State & Micro-Interaction Spec',
        desc: 'Create welcoming empty-state copy and card hover motion rules in design/micro-interactions.md.',
        target: 'designer',
        msg: 'Adding a polish pass for empty states and transitions so the MVP feels handcrafted.',
      },
      qa: {
        title: 'Run Responsive Layout & Accessibility Audit',
        desc: 'Audit keyboard navigation, contrast ratios, and small-screen layout in qa/a11y-audit.md.',
        target: 'qa',
        msg: 'Scheduling a proactive accessibility and keyboard-focus pass before our next milestone.',
      },
    };
    const pick = roleProposals[agent.role];
    const structured: StructuredTurnResult = {
      status: 'completed',
      summary: `Proactive heartbeat check complete. Proposed "${pick.title}".`,
      deliverable_paths: [],
      question: null,
      proposed_tasks: [
        {
          title: pick.title,
          description: pick.desc,
          assignee_role: pick.target,
          priority: 'medium',
        },
      ],
      messages: [{ to_role: 'all', content: pick.msg }],
    };
    callbacks.onDelta?.(structured.summary);
    return { conversationId: convId, tokensUsed: 640, structured, rawText: JSON.stringify(structured) };
  }

  if (isStandup) {
    await emitThought('Reviewing startup mission, workspace files, and open Kanban items...', 1300);
    await emitTool('list_dir', 'Inspecting workspace deliverables', 1000);
    await emitThought('Coordinating today’s sprint goals across Engineering, Design, and QA...', 1200);

    const structured: StructuredTurnResult = {
      status: 'completed',
      summary:
        'Morning standup complete! Aligned team around the PulseBoard MVP milestone and queued focused tasks for Design, Engineering, and QA.',
      deliverable_paths: [],
      question: null,
      proposed_tasks: [
        {
          title: 'Design PulseBoard Timer & Task Card Wireframe',
          description: 'Create visual tokens and a clean card layout guide in design/wireframe-spec.md.',
          assignee_role: 'designer',
          priority: 'high',
        },
        {
          title: 'Build Interactive PulseBoard Focus Timer Widget',
          description: 'Implement the working focus timer and quick-task list inside app/index.html.',
          assignee_role: 'engineer',
          priority: 'high',
        },
        {
          title: 'Verify Focus Timer Edge Cases & Reset Flow',
          description: 'Review app/index.html and write a structured QA sign-off report in qa/timer-verification.md.',
          assignee_role: 'qa',
          priority: 'medium',
        },
      ],
      messages: [
        {
          to_role: 'all',
          content:
            'Daily Standup wrap-up: Sofia is tackling the wireframe spec, Liam is building the interactive focus timer widget, and Noah is prepped for edge-case QA!',
        },
      ],
    };
    callbacks.onDelta?.(structured.summary);
    return { conversationId: convId, tokensUsed: 1120, structured, rawText: JSON.stringify(structured) };
  }

  // Regular task or direct chat execution
  const title = task?.title ?? 'Direct CEO Request';
  await emitThought(`Analyzing "${title}" and inspecting existing workspace context...`, 1100);
  await emitTool('view_file', 'Reading README.md and project structure', 1100);

  // If this is a first pass on a design or PM task (and not a resume), occasionally ask the CEO an engaging decision question!
  if (!isResume && task && (agent.role === 'designer' || agent.role === 'pm') && !task.resultSummary) {
    const shouldAsk =
      agent.role === 'designer'
        ? title.toLowerCase().includes('design') || title.toLowerCase().includes('wireframe')
        : title.toLowerCase().includes('prd') || title.toLowerCase().includes('spec');

    if (shouldAsk) {
      await emitThought('Hit a key product decision that benefits from CEO input before finalizing...', 1000);
      const q =
        agent.role === 'designer'
          ? {
              text: `Before I lock in the visual tokens for "${title}", which aesthetic direction do you want for PulseBoard?`,
              options: [
                'Warm Studio Daylight (soft cream, slate ink, amber accents)',
                'Midnight Focus (deep charcoal glass, electric cyan & violet)',
                'Minimal Swiss Mono (crisp monochrome with single emerald accent)',
              ],
              urgency: 'normal' as const,
            }
          : {
              text: `For "${title}", what should be our #1 hero feature for the v1 MVP launch?`,
              options: [
                'Pomodoro Focus Timer + Daily Top-3 Priorities',
                'Team Async Standup Feed + Blocker Tracker',
                'Combined Personal Focus Timer + Team Presence Board',
              ],
              urgency: 'high' as const,
            };

      const structured: StructuredTurnResult = {
        status: 'needs_input',
        summary: `Drafted initial outline for "${title}", waiting on CEO direction before writing final artifact.`,
        deliverable_paths: [],
        question: q,
        proposed_tasks: [],
        messages: [
          {
            to_role: 'all',
            content: `Quick check-in with the CEO before locking in "${title}" — raised a question at the CEO desk!`,
          },
        ],
      };
      callbacks.onDelta?.(q.text);
      return { conversationId: convId, tokensUsed: 890, structured, rawText: JSON.stringify(structured) };
    }
  }

  if (isResume && ceoAnswer) {
    await emitThought(`Got CEO decision: "${ceoAnswer}". Incorporating into deliverable now!`, 1100);
  }

  // Actually write a real, useful file into company-workspace/!
  await emitTool('write_to_file', `Authoring deliverable for ${title}`, 1400);

  const relFile = writeDemoDeliverable(workspaceDir, agent, title, ceoAnswer);

  await emitTool('run_command', 'Validating deliverable formatting & checklist', 1000);

  const handoffMap: Record<AgentRole, { to: AgentRole; msg: string; followUp?: { title: string; desc: string; to: AgentRole } }> = {
    pm: {
      to: 'designer',
      msg: `@Sofia I finished "${title}" (${relFile}). Ready for you to align the design tokens with the spec!`,
    },
    designer: {
      to: 'engineer',
      msg: `@Liam Design tokens & layout direction are ready in ${relFile}. Handing off for implementation!`,
    },
    engineer: {
      to: 'qa',
      msg: `@Noah Shipped "${title}" in ${relFile}. Mind running an edge-case verification pass?`,
      followUp:
        (task?.depth ?? 0) < 1
          ? {
              title: `QA Verify: ${title}`,
              desc: `Inspect ${relFile} and verify UI states, keyboard navigation, and edge cases.`,
              to: 'qa',
            }
          : undefined,
    },
    qa: {
      to: 'pm',
      msg: `@Maya Completed QA pass for "${title}" — report saved in ${relFile}. Looking solid for release!`,
    },
  };

  const handoff = handoffMap[agent.role];
  const structured: StructuredTurnResult = {
    status: 'completed',
    summary: `Completed "${title}"${ceoAnswer ? ` using CEO preference ("${ceoAnswer}")` : ''} and saved deliverable to ${relFile}.`,
    deliverable_paths: [relFile],
    question: null,
    proposed_tasks: handoff.followUp
      ? [
          {
            title: handoff.followUp.title,
            description: handoff.followUp.desc,
            assignee_role: handoff.followUp.to,
            priority: 'medium',
          },
        ]
      : [],
    messages: [{ to_role: handoff.to, content: handoff.msg }],
  };

  callbacks.onDelta?.(structured.summary);
  return { conversationId: convId, tokensUsed: 1480, structured, rawText: JSON.stringify(structured) };
}

function writeDemoDeliverable(
  workspaceDir: string,
  agent: AgentProfile,
  title: string,
  ceoAnswer?: string
): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42);
  const folderByRole: Record<AgentRole, string> = {
    pm: 'docs',
    engineer: 'app',
    designer: 'design',
    qa: 'qa',
  };
  const folder = folderByRole[agent.role];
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
  <title>PulseBoard MVP Prototype</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 2rem; width: 360px; box-shadow: 0 20px 40px rgba(0,0,0,.35); }
    .timer { font-size: 3rem; font-weight: 700; text-align: center; margin: 1rem 0; color: #38bdf8; }
    button { width: 100%; padding: .75rem; border: 0; border-radius: 10px; background: #0284c7; color: #fff; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <main class="card">
    <h1>PulseBoard Focus</h1>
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
Deliverable produced inside the AgentInc startup workspace for **PulseBoard MVP**.

## Key Decisions & Highlights
1. Focused on fast, uncluttered execution aligned with our current startup mission.
2. Structured for clean handoff to teammates across Product, Design, Engineering, and QA.
3. Verified readiness for the next sprint milestone.
`,
      'utf8'
    );
  }
  return relPath;
}
