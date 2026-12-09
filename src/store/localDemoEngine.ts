import type {
  ActivityEvent,
  AgentProfile,
  AgentQuestion,
  CompanyMessage,
  CompanySettings,
  CompanySnapshot,
  TaskItem,
  WorkDelivery,
  WorkspaceFileEntry,
} from '../../shared/types';
import { classifyFile } from '../../shared/fileTypes';
import { buildAgentFromSpec, COMPANY_TEMPLATES, deskZone, findByStyle, getLeadAgent, WORK_STYLES } from '../../shared/company';
import type { StreamLine } from './useCompanyStore';


export interface SandboxCallbacks {
  getAgents: () => AgentProfile[];
  getTasks: () => TaskItem[];
  updateAgent: (id: string, patch: Partial<AgentProfile>) => void;
  upsertTask: (task: TaskItem) => void;
  addQuestion: (q: AgentQuestion) => void;
  addMessage: (m: CompanyMessage) => void;
  addActivity: (a: ActivityEvent) => void;
  addDelivery: (d: WorkDelivery) => void;
  pushStream: (agentId: string, line: Omit<StreamLine, 'id' | 'timestamp'>) => void;
  upsertVirtualFile: (path: string, content: string) => void;
  setToast: (msg: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

export const INITIAL_VIRTUAL_FILES: Record<string, string> = {
  'app/index.html': `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PulseBoard — Studio Focus Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center;
      font-family: system-ui, -apple-system, sans-serif;
      background: radial-gradient(circle at top, #28201a, #14100d);
      color: #f6efe4; padding: 24px;
    }
    .card {
      width: min(400px, 100%); background: #211a15; border: 1px solid rgba(212, 163, 89, 0.35);
      border-radius: 18px; padding: 28px; box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    }
    .kicker { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #d4a359; font-weight: 700; }
    h1 { margin: 6px 0 4px; font-size: 1.45rem; }
    p { margin: 0 0 18px; color: #bfb19f; font-size: 0.88rem; }
    .clock {
      font-size: 3.4rem; font-weight: 800; text-align: center; padding: 18px;
      border-radius: 14px; background: rgba(15, 11, 8, 0.65); color: #f6d899;
      font-variant-numeric: tabular-nums; margin-bottom: 18px;
    }
    .row { display: flex; gap: 10px; }
    button {
      flex: 1; padding: 11px 14px; border-radius: 10px; border: 1px solid rgba(212,163,89,0.45);
      background: linear-gradient(135deg, #d4a359, #a97128); color: #1a120b;
      font-weight: 700; cursor: pointer;
    }
    button.sec { background: rgba(255,255,255,0.06); color: #f6efe4; }
  </style>
</head>
<body>
  <main class="card">
    <div class="kicker">Live Workspace Website</div>
    <h1>PulseBoard Focus Studio</h1>
    <p>Interactive prototype built inside your AgentInc workspace.</p>
    <div class="clock" id="clock">25:00</div>
    <div class="row">
      <button id="toggle">Start Session</button>
      <button class="sec" id="reset">Reset</button>
    </div>
  </main>
  <script>
    let secs = 1500, timer = null;
    const el = document.getElementById('clock');
    const toggle = document.getElementById('toggle');
    const render = () => { el.textContent = String(Math.floor(secs/60)).padStart(2,'0') + ':' + String(secs%60).padStart(2,'0'); };
    toggle.onclick = () => {
      if (timer) { clearInterval(timer); timer = null; toggle.textContent = 'Resume'; return; }
      toggle.textContent = 'Pause';
      timer = setInterval(() => { if (secs > 0) { secs--; render(); } }, 1000);
    };
    document.getElementById('reset').onclick = () => { clearInterval(timer); timer = null; secs = 1500; toggle.textContent = 'Start Session'; render(); };
  </script>
</body>
</html>`,
  'design/brand-poster.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="640" y2="400" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#221913"/>
      <stop offset="100%" stop-color="#110d0a"/>
    </linearGradient>
    <linearGradient id="gold" x1="180" y1="70" x2="460" y2="330" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#f7dca0"/>
      <stop offset="100%" stop-color="#b87e2e"/>
    </linearGradient>
  </defs>
  <rect width="640" height="400" rx="20" fill="url(#bg)"/>
  <rect x="24" y="24" width="592" height="352" rx="12" stroke="#d4a359" stroke-opacity="0.32" stroke-width="1.5"/>
  <circle cx="320" cy="175" r="96" stroke="#38bdf8" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="10 8"/>
  <path d="M320 92L252 248H288L304 208H336L352 248H388L320 92ZM312 178L320 156L328 178H312Z" fill="url(#gold)"/>
  <text x="320" y="302" text-anchor="middle" fill="#f6efe4" font-family="Georgia, serif" font-size="28" font-weight="700" letter-spacing="4">PULSEBOARD</text>
  <text x="320" y="330" text-anchor="middle" fill="#cbb79b" font-family="system-ui, sans-serif" font-size="13" letter-spacing="3">CRAFTED BY SOFIA ROSSI · PRODUCT DESIGN</text>
</svg>`,
  'docs/prd.md': `# PulseBoard MVP — Product Requirements

> Prepared by **Maya Chen** · Product Manager

## Vision
Give distributed startup teams a calm, tactile workspace for deep focus timers, top-3 daily priorities, and async team presence.

## Core Milestones
- [x] Interactive 25-minute focus timer prototype (\`app/index.html\`)
- [x] Brand visual poster & brass-studio tokens (\`design/brand-poster.svg\`)
- [ ] Keyboard shortcuts & QA verification matrix

| Metric | Target | Owner |
| --- | --- | --- |
| First Focus Session | < 15s from open | Liam |
| Accessibility Score | 100% WCAG AA | Noah |
| Visual Craft | Tactile Studio | Sofia |
`,
  'src/focusEngine.ts': `export interface FocusSession {
  presetMinutes: 15 | 25 | 50;
  remainingSeconds: number;
  running: boolean;
}

export function createFocusSession(presetMinutes: 15 | 25 | 50 = 25): FocusSession {
  return {
    presetMinutes,
    remainingSeconds: presetMinutes * 60,
    running: false,
  };
}

export function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return \`\${String(mins).padStart(2, '0')}:\${String(secs).padStart(2, '0')}\`;
}
`,
};

export function createInitialSandboxSnapshot(): CompanySnapshot {
  const now = new Date().toISOString();
  const settings: CompanySettings = {
    companyName: 'AgentInc',
    mission: 'Build PulseBoard — a clean, fast team productivity & focus dashboard MVP.',
    runnerMode: 'demo',
    defaultModel: 'gemini-4-neon-medium',
    autopilotEnabled: false,
    heartbeatSeconds: 90,
    dailyStandupTime: '09:00',
    maxDelegationDepth: 2,
    agyPermissionMode: 'accept-edits',
    workspacePath: 'sample-studio-workspace',
    workspaceConfigured: false,
  };

  const taken = new Set<string>();
  const agents: AgentProfile[] = COMPANY_TEMPLATES[0].employees.map((spec, i) => ({
    ...buildAgentFromSpec(spec, i, taken, { model: 'gemini-4-neon-medium', effort: 'medium' }),
    lastActiveAt: now,
  }));

  const tasks: TaskItem[] = [
    {
      id: 'sandbox_task_1',
      title: 'Draft PulseBoard MVP Product Spec',
      description: 'Write a 1-page PRD in docs/prd.md covering core user stories and milestone tasks.',
      status: 'assigned',
      priority: 'high',
      assigneeId: 'pm',
      createdBy: 'ceo',
      parentTaskId: null,
      depth: 0,
      resultSummary: null,
      deliverablePaths: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sandbox_task_2',
      title: 'Create PulseBoard Design Tokens & Palette',
      description: 'Define brand colors, typography scale, and layout direction in design/tokens.md.',
      status: 'backlog',
      priority: 'medium',
      assigneeId: 'designer',
      createdBy: 'ceo',
      parentTaskId: null,
      depth: 0,
      resultSummary: null,
      deliverablePaths: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sandbox_task_3',
      title: 'Scaffold Core Focus Timer Prototype',
      description: 'Build an interactive focus timer prototype inside app/index.html.',
      status: 'backlog',
      priority: 'medium',
      assigneeId: 'engineer',
      createdBy: 'ceo',
      parentTaskId: null,
      depth: 0,
      resultSummary: null,
      deliverablePaths: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sandbox_task_4',
      title: 'Author MVP Quality & Edge-Case Checklist',
      description: 'Create qa/test-plan.md covering functional and keyboard accessibility checks.',
      status: 'backlog',
      priority: 'low',
      assigneeId: 'qa',
      createdBy: 'ceo',
      parentTaskId: null,
      depth: 0,
      resultSummary: null,
      deliverablePaths: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    settings,
    agents,
    tasks,
    questions: [],
    messages: [
      {
        id: 'sandbox_msg_welcome',
        fromId: 'pm',
        fromName: 'Maya Chen',
        toId: null,
        channel: 'general',
        content:
          'Welcome to AgentInc! Click the 3D File Shelf on the left wall to inspect workspace files, or run any task and watch an employee walk over to hand you their finished 3D folder!',
        createdAt: now,
      },
    ],
    activities: [],
    deliveries: [],
    availableModels: [
      { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
      { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)' },
      { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
      { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)' },
      { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
      { id: 'gemini-4-hydrogen-xhigh', label: 'Gemini 4 Hydrogen (XHigh)' },
      { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
      { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
      { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
      { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' },
      { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' },
      { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
      { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
      { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
    ],
    agyAvailable: false,
    claudeAvailable: false,
    workspaceInfo: {
      currentPath: 'sample-studio-workspace',
      displayName: 'sample-studio-workspace',
      configured: false,
      defaultPath: 'sample-studio-workspace',
      homePath: '',
      recentPaths: [],
      exists: true,
      fileCount: Object.keys(INITIAL_VIRTUAL_FILES).length,
    },
  };
}

export function virtualFilesToEntries(files: Record<string, string>): WorkspaceFileEntry[] {
  const now = new Date().toISOString();
  return Object.entries(files).map(([filePath, content]) => {
    const info = classifyFile(filePath);
    return {
      path: filePath,
      name: filePath.split('/').pop() ?? filePath,
      size: new Blob([content]).size,
      updatedAt: now,
      kind: info.kind,
      extension: info.extension,
      mimeType: info.mimeType,
    };
  });
}

export async function runSandboxShowcase(cb: SandboxCallbacks) {
  cb.addActivity({
    id: uid('act'),
    agentId: null,
    kind: 'ritual',
    summary: 'Started the office showcase',
    timestamp: new Date().toISOString(),
  });

  const team = cb.getAgents();
  if (team.length === 0) return;
  const pm = findByStyle(team, 'pm')!;
  const eng = findByStyle(team, 'engineer')!;
  const des = findByStyle(team, 'designer')!;
  const qa = findByStyle(team, 'qa')!;
  const first = (a: AgentProfile) => a.name.split(' ')[0];

  cb.updateAgent(pm.id, { visualState: 'TASK_RECEIVED', targetZone: 'task_board', statusDetail: 'Picking up a new task' });
  cb.updateAgent(eng.id, {
    visualState: 'WORKING',
    targetZone: deskZone(eng.id),
    statusDetail: 'Heads down building',
    activeTool: 'write_file',
  });
  cb.updateAgent(des.id, { visualState: 'HAS_QUESTION', targetZone: 'ceo_desk', statusDetail: 'Waiting on a decision from you' });
  cb.updateAgent(qa.id, { visualState: 'IDLE', targetZone: 'coffee_lounge', statusDetail: 'Coffee break' });

  await sleep(3400);

  cb.updateAgent(pm.id, {
    visualState: 'COLLABORATING',
    targetZone: 'meeting_room',
    statusDetail: `Syncing with ${first(qa)}`,
    collaboratingWith: qa.id,
  });
  cb.updateAgent(qa.id, {
    visualState: 'COLLABORATING',
    targetZone: 'meeting_room',
    statusDetail: `Syncing with ${first(pm)}`,
    collaboratingWith: pm.id,
  });

  cb.addDelivery({
    id: uid('del'),
    taskId: null,
    taskTitle: 'Showcase delivery',
    agentId: eng.id,
    agentName: eng.name,
    agentTitle: eng.title,
    agentAccent: eng.accentColor,
    agentShirtColor: eng.shirtColor,
    summary: 'A sample website, poster and plan — drag the folder cover to open it.',
    deliverablePaths: ['app/index.html', 'design/brand-poster.svg', 'docs/prd.md'],
    deliveredAt: new Date().toISOString(),
    opened: false,
  });
  cb.updateAgent(eng.id, {
    visualState: 'DELIVERING',
    targetZone: 'ceo_desk',
    statusDetail: 'Bringing you a finished folder',
    activeTool: null,
  });
  cb.updateAgent(des.id, { visualState: 'THINKING', targetZone: deskZone(des.id), statusDetail: 'Refining the details...' });

  await sleep(5200);

  cb.updateAgent(des.id, { visualState: 'TASK_FINISHED', targetZone: deskZone(des.id), statusDetail: 'Finished!' });
  cb.updateAgent(pm.id, { visualState: 'IDLE', targetZone: deskZone(pm.id), statusDetail: 'Reviewing the plan', collaboratingWith: null });
  cb.updateAgent(qa.id, {
    visualState: 'WORKING',
    targetZone: deskZone(qa.id),
    statusDetail: 'Checking the latest work',
    activeTool: 'run_command',
  });

  await sleep(4500);

  for (const a of cb.getAgents()) {
    cb.updateAgent(a.id, {
      visualState: 'IDLE',
      targetZone: deskZone(a.id),
      statusDetail: 'Ready for next task',
      activeTool: null,
      collaboratingWith: null,
    });
  }
}

const STANDUP_FOCUS: Record<AgentProfile['role'], string> = {
  pm: 'Update the plan and priorities',
  engineer: 'Build the next working piece',
  designer: 'Design the next screen or visual',
  qa: 'Review what was delivered yesterday',
  writer: 'Draft the next piece of writing',
  analyst: 'Research the open questions',
  marketer: 'Plan the next promotion',
  support: 'Clear the support and admin queue',
};

export async function runSandboxStandup(cb: SandboxCallbacks, mission: string) {
  const team = cb.getAgents();
  const lead = getLeadAgent(team);
  if (!lead) return;
  for (const a of team) {
    cb.updateAgent(a.id, {
      visualState: 'COLLABORATING',
      targetZone: 'meeting_room',
      statusDetail: 'In the team meeting',
      collaboratingWith: lead.id,
    });
  }
  cb.pushStream(lead.id, { kind: 'thought', text: 'Gathering everyone in the meeting area...' });
  await sleep(2200);

  cb.pushStream(lead.id, { kind: 'tool', toolName: 'list_dir', text: 'Looking over the board and goals' });
  await sleep(1400);

  const now = new Date().toISOString();
  const picks = team.filter((a) => a.id !== lead.id).slice(0, 3);
  picks.forEach((p, i) =>
    cb.upsertTask({
      id: uid('task'),
      title: STANDUP_FOCUS[p.role],
      description: `Move the mission forward: ${mission}`,
      status: 'assigned',
      priority: i === 0 ? 'high' : 'medium',
      assigneeId: p.id,
      createdBy: lead.id,
      parentTaskId: null,
      depth: 1,
      resultSummary: null,
      deliverablePaths: [],
      createdAt: now,
      updatedAt: now,
    })
  );

  cb.addMessage({
    id: uid('msg'),
    fromId: lead.id,
    fromName: lead.name,
    toId: null,
    channel: 'standup',
    content:
      picks.length > 0
        ? `Meeting done. Today: ${picks.map((p) => `${p.name.split(' ')[0]} — ${STANDUP_FOCUS[p.role].toLowerCase()}`).join('; ')}.`
        : 'Meeting done — I will keep working through my own list today.',
    createdAt: now,
  });

  cb.updateAgent(lead.id, {
    visualState: 'TASK_FINISHED',
    targetZone: deskZone(lead.id),
    statusDetail: 'Posted the meeting notes',
    collaboratingWith: null,
  });
  for (const a of team) {
    if (a.id === lead.id) continue;
    cb.updateAgent(a.id, {
      visualState: 'IDLE',
      targetZone: deskZone(a.id),
      statusDetail: 'Back at desk after the meeting',
      collaboratingWith: null,
    });
  }
  await sleep(3600);
  cb.updateAgent(lead.id, { visualState: 'IDLE', statusDetail: 'Reviewing the plan' });
}

export async function runSandboxTask(
  task: TaskItem,
  cb: SandboxCallbacks,
  ceoAnswer?: string
) {
  const agent =
    cb.getAgents().find((a) => a.id === task.assigneeId) ?? getLeadAgent(cb.getAgents());
  if (!agent) return;
  const id = agent.id;

  cb.upsertTask({ ...task, status: 'in_progress', updatedAt: new Date().toISOString() });
  cb.updateAgent(id, {
    visualState: 'TASK_RECEIVED',
    targetZone: 'task_board',
    currentTaskId: task.id,
    statusDetail: `Picking up: ${task.title}`,
  });
  cb.pushStream(id, { kind: 'thought', text: `Picked up "${task.title}" from the Kanban board.` });
  await sleep(1600);

  cb.updateAgent(id, {
    visualState: 'THINKING',
    targetZone: deskZone(id),
    statusDetail: `Planning: ${task.title}`,
  });
  cb.pushStream(id, {
    kind: 'thought',
    text: ceoAnswer
      ? `Applying CEO decision: "${ceoAnswer}"`
      : `Analyzing requirements for "${task.title}"...`,
  });
  await sleep(1300);

  if (!ceoAnswer && (agent.role === 'designer' || agent.role === 'pm') && !task.resultSummary) {
    const qText =
      agent.role === 'designer'
        ? `Before I finish "${task.title}", which look should we go with?`
        : `For "${task.title}", what matters most for the first version?`;
    const options =
      agent.role === 'designer'
        ? ['Warm and friendly', 'Dark and focused', 'Clean and minimal']
        : ['Ship something small quickly', 'Cover the most important need well', 'Explore options first'];

    const question: AgentQuestion = {
      id: uid('q'),
      agentId: id,
      taskId: task.id,
      question: qText,
      options,
      urgency: 'high',
      status: 'pending',
      answer: null,
      createdAt: new Date().toISOString(),
      answeredAt: null,
    };
    cb.addQuestion(question);
    cb.upsertTask({
      ...task,
      status: 'waiting_for_human',
      resultSummary: 'Waiting on CEO input before finalizing.',
      updatedAt: new Date().toISOString(),
    });
    cb.updateAgent(id, {
      visualState: 'HAS_QUESTION',
      targetZone: 'ceo_desk',
      statusDetail: `Question: ${qText.slice(0, 56)}`,
    });
    cb.pushStream(id, { kind: 'delta', text: qText });
    cb.setToast(`${agent.name} walked to the CEO Desk with a question!`);
    return;
  }

  cb.updateAgent(id, {
    visualState: 'WORKING',
    targetZone: deskZone(id),
    activeTool: 'write_file',
    statusDetail: `Authoring deliverable for ${task.title}`,
  });
  cb.pushStream(id, { kind: 'tool', toolName: 'write_file', text: `Writing deliverable for "${task.title}"` });
  await sleep(1700);

  const folder = WORK_STYLES[agent.role].folder;
  const slug = task.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  const isWeb = agent.role === 'engineer' && /prototype|timer|web|page|dashboard/i.test(task.title);
  const relPath = isWeb ? `${folder}/${slug || 'prototype'}.html` : `${folder}/${slug || 'deliverable'}.md`;

  if (isWeb) {
    cb.upsertVirtualFile(relPath, INITIAL_VIRTUAL_FILES['app/index.html']);
  } else {
    cb.upsertVirtualFile(
      relPath,
      `# ${task.title}\n\n- **Author:** ${agent.name} (${agent.title})\n- **Status:** Ready for CEO Review\n${
        ceoAnswer ? `- **CEO Direction:** ${ceoAnswer}\n` : ''
      }\n## Deliverable Summary\nCompleted deliverable ready inside the AgentInc workspace. Drag the 3D folder cover to open and close this document anytime!\n`
    );
  }

  cb.updateAgent(id, {
    visualState: 'WORKING',
    activeTool: 'run_command',
    statusDetail: 'Verifying deliverable...',
  });
  cb.pushStream(id, { kind: 'tool', toolName: 'run_command', text: 'Validating formatting and links' });
  await sleep(1000);

  const summary = `Completed "${task.title}" and saved ${relPath}.`;
  cb.upsertTask({
    ...task,
    status: 'done',
    resultSummary: summary,
    deliverablePaths: [relPath],
    updatedAt: new Date().toISOString(),
  });
  cb.addMessage({
    id: uid('msg'),
    fromId: id,
    fromName: agent.name,
    toId: null,
    channel: 'general',
    content: summary,
    createdAt: new Date().toISOString(),
  });
  cb.pushStream(id, { kind: 'done', text: summary });

  // Hand-deliver the completed work to the CEO Desk!
  cb.addDelivery({
    id: uid('del'),
    taskId: task.id,
    taskTitle: task.title,
    agentId: agent.id,
    agentName: agent.name,
    agentTitle: agent.title,
    agentAccent: agent.accentColor,
    agentShirtColor: agent.shirtColor,
    summary,
    deliverablePaths: [relPath],
    deliveredAt: new Date().toISOString(),
    opened: false,
  });

  cb.updateAgent(id, {
    visualState: 'DELIVERING',
    targetZone: 'ceo_desk',
    currentTaskId: null,
    activeTool: null,
    dailyRuns: agent.dailyRuns + 1,
    totalTokens: agent.totalTokens + 1180,
    statusDetail: `Handing over ${relPath} to CEO`,
  });
  cb.addActivity({
    id: uid('act'),
    agentId: id,
    kind: 'delivery',
    summary: `${agent.name} walked to your desk with ${relPath}`,
    timestamp: new Date().toISOString(),
  });

  // Gently leave folder on CEO desk after 14s if user hasn't taken it yet
  await sleep(14_000);
  const current = cb.getAgents().find((a) => a.id === id);
  if (current && current.visualState === 'DELIVERING') {
    cb.updateAgent(id, {
      visualState: 'IDLE',
      targetZone: Math.random() < 0.35 ? 'coffee_lounge' : deskZone(id),
      statusDetail: 'Left dossier on CEO desk',
    });
  }
}

export async function runSandboxChat(agentId: string, message: string, cb: SandboxCallbacks) {
  const agent = cb.getAgents().find((a) => a.id === agentId);
  if (!agent) return;
  const id = agent.id;
  const now = new Date().toISOString();

  cb.addMessage({
    id: uid('msg'),
    fromId: 'ceo',
    fromName: 'CEO (You)',
    toId: id,
    channel: 'dm',
    content: message,
    createdAt: now,
  });

  cb.updateAgent(id, {
    visualState: 'THINKING',
    targetZone: deskZone(id),
    statusDetail: 'Responding to CEO message',
  });
  cb.pushStream(id, { kind: 'thought', text: `Reading CEO note: "${message.slice(0, 64)}"` });
  await sleep(1200);

  cb.updateAgent(id, {
    visualState: 'WORKING',
    activeTool: 'agent_response',
    statusDetail: 'Drafting reply...',
  });
  await sleep(1000);

  const reply = `Got it! As ${agent.title}, I'll take care of "${message.slice(0, 80)}". (This is a preview — install the desktop app or connect your computer to have me do real work.)`;
  cb.addMessage({
    id: uid('msg'),
    fromId: id,
    fromName: agent.name,
    toId: 'ceo',
    channel: 'dm',
    content: reply,
    createdAt: new Date().toISOString(),
  });
  cb.pushStream(id, { kind: 'done', text: reply });
  cb.updateAgent(id, {
    visualState: 'TASK_FINISHED',
    activeTool: null,
    statusDetail: 'Replied to CEO',
  });

  await sleep(2600);
  cb.updateAgent(id, { visualState: 'IDLE', statusDetail: 'Ready for next task' });
}
