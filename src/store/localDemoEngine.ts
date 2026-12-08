import type {
  ActivityEvent,
  AgentProfile,
  AgentQuestion,
  AgentRole,
  CompanyMessage,
  CompanySettings,
  CompanySnapshot,
  OfficeZone,
  TaskItem,
  TaskPriority,
  WorkDelivery,
  WorkspaceFileEntry,
} from '../../shared/types';
import { classifyFile } from '../../shared/fileTypes';
import type { StreamLine } from './useCompanyStore';

export const ROLE_TO_DESK: Record<AgentRole, OfficeZone> = {
  pm: 'desk_pm',
  engineer: 'desk_engineer',
  designer: 'desk_designer',
  qa: 'desk_qa',
};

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

  const agents: AgentProfile[] = [
    {
      id: 'pm',
      name: 'Maya Chen',
      title: 'Product Manager',
      role: 'pm',
      accentColor: '#a78bfa',
      shirtColor: '#6d28d9',
      hairColor: '#1f1a24',
      skinTone: '#f2c6a0',
      model: 'gemini-4-neon-medium',
      effort: 'medium',
      systemPrompt: 'Own roadmap, user stories, standups, and unblock Engineering, Design, and QA.',
      conversationId: null,
      visualState: 'IDLE',
      targetZone: 'desk_pm',
      currentTaskId: null,
      statusDetail: 'Reviewing product roadmap',
      activeTool: null,
      collaboratingWith: null,
      dailyRuns: 0,
      maxDailyRuns: 30,
      totalTokens: 0,
      lastActiveAt: now,
    },
    {
      id: 'engineer',
      name: 'Liam Brooks',
      title: 'Software Engineer',
      role: 'engineer',
      accentColor: '#38bdf8',
      shirtColor: '#0284c7',
      hairColor: '#3f2a1d',
      skinTone: '#e8bc99',
      model: 'gemini-4-neon-high',
      effort: 'high',
      systemPrompt: 'Architect and ship clean TypeScript/React/HTML code and hand off to QA.',
      conversationId: null,
      visualState: 'IDLE',
      targetZone: 'desk_engineer',
      currentTaskId: null,
      statusDetail: 'Ready to ship code',
      activeTool: null,
      collaboratingWith: null,
      dailyRuns: 0,
      maxDailyRuns: 30,
      totalTokens: 0,
      lastActiveAt: now,
    },
    {
      id: 'designer',
      name: 'Sofia Rossi',
      title: 'Product Designer',
      role: 'designer',
      accentColor: '#fb7185',
      shirtColor: '#e11d48',
      hairColor: '#5b2c1a',
      skinTone: '#f5cfb2',
      model: 'gemini-4-hydrogen-medium',
      effort: 'medium',
      systemPrompt: 'Design visual tokens, wireframes, and interactive UI polish.',
      conversationId: null,
      visualState: 'IDLE',
      targetZone: 'desk_designer',
      currentTaskId: null,
      statusDetail: 'Sketching UI concepts',
      activeTool: null,
      collaboratingWith: null,
      dailyRuns: 0,
      maxDailyRuns: 30,
      totalTokens: 0,
      lastActiveAt: now,
    },
    {
      id: 'qa',
      name: 'Noah Kim',
      title: 'QA Engineer',
      role: 'qa',
      accentColor: '#34d399',
      shirtColor: '#059669',
      hairColor: '#17171d',
      skinTone: '#efc49e',
      model: 'gemini-4-carbon-medium',
      effort: 'medium',
      systemPrompt: 'Verify deliverables, author test checklists, and surface edge-case regressions.',
      conversationId: null,
      visualState: 'IDLE',
      targetZone: 'desk_qa',
      currentTaskId: null,
      statusDetail: 'Monitoring quality metrics',
      activeTool: null,
      collaboratingWith: null,
      dailyRuns: 0,
      maxDailyRuns: 30,
      totalTokens: 0,
      lastActiveAt: now,
    },
  ];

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
    summary: 'Started 3D Office Animation Showcase',
    timestamp: new Date().toISOString(),
  });

  cb.updateAgent('pm', {
    visualState: 'TASK_RECEIVED',
    targetZone: 'task_board',
    statusDetail: 'Grabbing new sprint ticket!',
  });
  cb.updateAgent('engineer', {
    visualState: 'WORKING',
    targetZone: 'desk_engineer',
    statusDetail: 'Coding PulseBoard website',
    activeTool: 'write_file',
  });
  cb.updateAgent('designer', {
    visualState: 'HAS_QUESTION',
    targetZone: 'ceo_desk',
    statusDetail: 'Waiting for CEO palette decision',
  });
  cb.updateAgent('qa', {
    visualState: 'IDLE',
    targetZone: 'coffee_lounge',
    statusDetail: 'Grabbing espresso break',
  });

  await sleep(3400);

  cb.updateAgent('pm', {
    visualState: 'COLLABORATING',
    targetZone: 'meeting_room',
    statusDetail: 'Syncing QA plan with Noah',
    collaboratingWith: 'qa',
  });
  cb.updateAgent('qa', {
    visualState: 'COLLABORATING',
    targetZone: 'meeting_room',
    statusDetail: 'Reviewing edge cases with Maya',
    collaboratingWith: 'pm',
  });

  // Liam walks right up to the CEO desk carrying a physical 3D dossier!
  const eng = cb.getAgents().find((a) => a.id === 'engineer');
  if (eng) {
    cb.addDelivery({
      id: uid('del'),
      taskId: null,
      taskTitle: 'PulseBoard Interactive Build',
      agentId: eng.id,
      agentName: eng.name,
      agentTitle: eng.title,
      agentAccent: eng.accentColor,
      agentShirtColor: eng.shirtColor,
      summary: 'Interactive website prototype, SVG brand poster, and PRD ready in this 3D folder — drag the cover left to open!',
      deliverablePaths: ['app/index.html', 'design/brand-poster.svg', 'docs/prd.md'],
      deliveredAt: new Date().toISOString(),
      opened: false,
    });
  }
  cb.updateAgent('engineer', {
    visualState: 'DELIVERING',
    targetZone: 'ceo_desk',
    statusDetail: 'Handing PulseBoard folder to CEO!',
    activeTool: null,
  });

  cb.updateAgent('designer', {
    visualState: 'THINKING',
    targetZone: 'desk_designer',
    statusDetail: 'Refining design tokens...',
  });

  await sleep(5200);

  cb.updateAgent('designer', {
    visualState: 'TASK_FINISHED',
    targetZone: 'desk_designer',
    statusDetail: 'Design system complete!',
  });
  cb.updateAgent('pm', {
    visualState: 'IDLE',
    targetZone: 'desk_pm',
    statusDetail: 'Reviewing product roadmap',
    collaboratingWith: null,
  });
  cb.updateAgent('qa', {
    visualState: 'WORKING',
    targetZone: 'desk_qa',
    statusDetail: 'Running automated test suite',
    activeTool: 'run_command',
  });

  await sleep(4500);

  for (const role of ['pm', 'engineer', 'designer', 'qa'] as const) {
    cb.updateAgent(role, {
      visualState: 'IDLE',
      targetZone: ROLE_TO_DESK[role],
      statusDetail: 'Ready for next task',
      activeTool: null,
      collaboratingWith: null,
    });
  }
}

export async function runSandboxStandup(cb: SandboxCallbacks) {
  for (const a of cb.getAgents()) {
    cb.updateAgent(a.id, {
      visualState: 'COLLABORATING',
      targetZone: 'meeting_room',
      statusDetail: 'In Daily Standup huddle',
      collaboratingWith: 'pm',
    });
  }
  cb.pushStream('pm', { kind: 'thought', text: 'Gathering team around the Meeting Room table...' });
  await sleep(2200);

  cb.pushStream('pm', { kind: 'tool', toolName: 'list_dir', text: 'Inspecting sprint backlog & goals' });
  await sleep(1400);

  const now = new Date().toISOString();
  const newTasks: Array<{ title: string; desc: string; assignee: AgentRole; prio: TaskPriority }> = [
    {
      title: 'Design PulseBoard Timer Card Layout',
      desc: 'Create clean visual card specs in design/timer-card.md.',
      assignee: 'designer',
      prio: 'high',
    },
    {
      title: 'Implement Interactive Pomodoro Controls',
      desc: 'Add start/pause/reset controls and session log in app/timer.ts.',
      assignee: 'engineer',
      prio: 'high',
    },
  ];
  for (const nt of newTasks) {
    cb.upsertTask({
      id: uid('task'),
      title: nt.title,
      description: nt.desc,
      status: 'assigned',
      priority: nt.prio,
      assigneeId: nt.assignee,
      createdBy: 'pm',
      parentTaskId: null,
      depth: 1,
      resultSummary: null,
      deliverablePaths: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  cb.addMessage({
    id: uid('msg'),
    fromId: 'pm',
    fromName: 'Maya Chen',
    toId: null,
    channel: 'standup',
    content: 'Daily Standup complete! Added focused sprint tasks for Sofia and Liam on the Kanban wall.',
    createdAt: now,
  });

  cb.updateAgent('pm', {
    visualState: 'TASK_FINISHED',
    targetZone: 'desk_pm',
    statusDetail: 'Standup wrap-up posted!',
    collaboratingWith: null,
  });
  for (const role of ['engineer', 'designer', 'qa'] as const) {
    cb.updateAgent(role, {
      visualState: 'IDLE',
      targetZone: ROLE_TO_DESK[role],
      statusDetail: 'Back at desk after standup',
      collaboratingWith: null,
    });
  }
  await sleep(3600);
  cb.updateAgent('pm', { visualState: 'IDLE', statusDetail: 'Reviewing product roadmap' });
}

export async function runSandboxTask(
  task: TaskItem,
  cb: SandboxCallbacks,
  ceoAnswer?: string
) {
  const role = (task.assigneeId ?? 'pm') as AgentRole;
  const agent = cb.getAgents().find((a) => a.id === role);
  if (!agent) return;

  cb.upsertTask({ ...task, status: 'in_progress', updatedAt: new Date().toISOString() });
  cb.updateAgent(role, {
    visualState: 'TASK_RECEIVED',
    targetZone: 'task_board',
    currentTaskId: task.id,
    statusDetail: `Picking up: ${task.title}`,
  });
  cb.pushStream(role, { kind: 'thought', text: `Picked up "${task.title}" from the Kanban board.` });
  await sleep(1600);

  cb.updateAgent(role, {
    visualState: 'THINKING',
    targetZone: ROLE_TO_DESK[role],
    statusDetail: `Planning: ${task.title}`,
  });
  cb.pushStream(role, {
    kind: 'thought',
    text: ceoAnswer
      ? `Applying CEO decision: "${ceoAnswer}"`
      : `Analyzing requirements for "${task.title}"...`,
  });
  await sleep(1300);

  if (!ceoAnswer && (role === 'designer' || role === 'pm') && !task.resultSummary) {
    const qText =
      role === 'designer'
        ? `Before finalizing "${task.title}", which visual theme should PulseBoard ship with?`
        : `For "${task.title}", which MVP hero capability should we prioritize first?`;
    const options =
      role === 'designer'
        ? ['Warm Studio Daylight', 'Midnight Focus Glass', 'Minimal Swiss Mono']
        : ['Focus Timer + Daily Top 3', 'Async Team Standup Feed', 'Combined Focus + Presence Board'];

    const question: AgentQuestion = {
      id: uid('q'),
      agentId: role,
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
    cb.updateAgent(role, {
      visualState: 'HAS_QUESTION',
      targetZone: 'ceo_desk',
      statusDetail: `Question: ${qText.slice(0, 56)}`,
    });
    cb.pushStream(role, { kind: 'delta', text: qText });
    cb.setToast(`${agent.name} walked to the CEO Desk with a question!`);
    return;
  }

  cb.updateAgent(role, {
    visualState: 'WORKING',
    targetZone: ROLE_TO_DESK[role],
    activeTool: 'write_file',
    statusDetail: `Authoring deliverable for ${task.title}`,
  });
  cb.pushStream(role, { kind: 'tool', toolName: 'write_file', text: `Writing deliverable for "${task.title}"` });
  await sleep(1700);

  const folder = role === 'pm' ? 'docs' : role === 'engineer' ? 'app' : role === 'designer' ? 'design' : 'qa';
  const slug = task.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  const isWeb = role === 'engineer' && /prototype|timer|web|page|dashboard/i.test(task.title);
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

  cb.updateAgent(role, {
    visualState: 'WORKING',
    activeTool: 'run_command',
    statusDetail: 'Verifying deliverable...',
  });
  cb.pushStream(role, { kind: 'tool', toolName: 'run_command', text: 'Validating formatting and links' });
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
    fromId: role,
    fromName: agent.name,
    toId: null,
    channel: 'general',
    content: summary,
    createdAt: new Date().toISOString(),
  });
  cb.pushStream(role, { kind: 'done', text: summary });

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

  cb.updateAgent(role, {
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
    agentId: role,
    kind: 'delivery',
    summary: `${agent.name} walked to your desk with ${relPath}`,
    timestamp: new Date().toISOString(),
  });

  // Gently leave folder on CEO desk after 14s if user hasn't taken it yet
  await sleep(14_000);
  const current = cb.getAgents().find((a) => a.id === role);
  if (current && current.visualState === 'DELIVERING') {
    cb.updateAgent(role, {
      visualState: 'IDLE',
      targetZone: Math.random() < 0.35 ? 'coffee_lounge' : ROLE_TO_DESK[role],
      statusDetail: 'Left dossier on CEO desk',
    });
  }
}

export async function runSandboxChat(agentId: string, message: string, cb: SandboxCallbacks) {
  const role = agentId as AgentRole;
  const agent = cb.getAgents().find((a) => a.id === role);
  if (!agent) return;
  const now = new Date().toISOString();

  cb.addMessage({
    id: uid('msg'),
    fromId: 'ceo',
    fromName: 'CEO (You)',
    toId: role,
    channel: 'dm',
    content: message,
    createdAt: now,
  });

  cb.updateAgent(role, {
    visualState: 'THINKING',
    targetZone: ROLE_TO_DESK[role],
    statusDetail: 'Responding to CEO message',
  });
  cb.pushStream(role, { kind: 'thought', text: `Reading CEO note: "${message.slice(0, 64)}"` });
  await sleep(1200);

  cb.updateAgent(role, {
    visualState: 'WORKING',
    activeTool: 'agent_response',
    statusDetail: 'Drafting reply...',
  });
  await sleep(1000);

  const reply = `Got it, boss! As ${agent.title}, I'm on "${message.slice(0, 80)}". (Connect your local Antigravity CLI bridge in the top bar for live agy execution!)`;
  cb.addMessage({
    id: uid('msg'),
    fromId: role,
    fromName: agent.name,
    toId: 'ceo',
    channel: 'dm',
    content: reply,
    createdAt: new Date().toISOString(),
  });
  cb.pushStream(role, { kind: 'done', text: reply });
  cb.updateAgent(role, {
    visualState: 'TASK_FINISHED',
    activeTool: null,
    statusDetail: 'Replied to CEO',
  });

  await sleep(2600);
  cb.updateAgent(role, { visualState: 'IDLE', statusDetail: 'Ready for next task' });
}
