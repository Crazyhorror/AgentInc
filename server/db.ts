import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ActivityEvent,
  AgentProfile,
  AgentQuestion,
  AgentRole,
  CompanyMessage,
  CompanySettings,
  OfficeZone,
  TaskItem,
  TaskPriority,
  TaskStatus,
  WorkDelivery,
} from '../shared/types.js';
import { extractEffortFromModelId } from '../shared/models.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'agentinc.sqlite');
export const DEFAULT_WORKSPACE_DIR = path.resolve(process.cwd(), 'company-workspace');

export const ROLE_TO_DESK: Record<AgentRole, OfficeZone> = {
  pm: 'desk_pm',
  engineer: 'desk_engineer',
  designer: 'desk_designer',
  qa: 'desk_qa',
};

const DEFAULT_SETTINGS: CompanySettings = {
  companyName: 'AgentInc',
  mission: 'Build PulseBoard — a clean, fast team productivity & focus dashboard MVP.',
  runnerMode: 'agy',
  defaultModel: 'gemini-4-neon-medium',
  autopilotEnabled: false,
  heartbeatSeconds: 90,
  dailyStandupTime: '09:00',
  maxDelegationDepth: 2,
  agyPermissionMode: 'accept-edits',
  workspacePath: DEFAULT_WORKSPACE_DIR,
  workspaceConfigured: false,
};

const INITIAL_AGENTS: Omit<AgentProfile, 'lastActiveAt'>[] = [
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
    systemPrompt:
      'You are Maya Chen, Product Manager at AgentInc. You own product roadmap, user stories, prioritization, daily standups, and unblocking the team. Create clear specs inside docs/ and delegate well-scoped tasks to Engineer (Liam), Designer (Sofia), and QA (Noah). Ask the CEO crisp questions whenever product direction or scope is ambiguous.',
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
    systemPrompt:
      'You are Liam Brooks, Staff Software Engineer at AgentInc. You design architecture, write clean, maintainable TypeScript/HTML/CSS/Python code inside the company workspace, fix bugs, and hand off finished builds to QA (Noah) for verification. Ask the CEO if an architectural trade-off requires a product decision.',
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
    model: 'gemini-4-neon-medium',
    effort: 'medium',
    systemPrompt:
      'You are Sofia Rossi, Lead Product Designer at AgentInc. You craft UI/UX specs, color palettes, typography tokens, wireframes (Markdown/SVG/HTML prototypes in design/), and visual polish reviews. Coordinate closely with PM (Maya) and Engineer (Liam). Ask the CEO when brand aesthetic choices need approval.',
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
    systemPrompt:
      'You are Noah Kim, QA & Reliability Engineer at AgentInc. You write test plans, edge-case checklists, automated checks, and bug reports inside qa/. You verify deliverables created by Engineer (Liam) and Designer (Sofia) and proactively propose bugfix tasks when you spot regressions.',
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
  },
];

export class CompanyStore {
  private db: DatabaseSync;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.db = new DatabaseSync(DB_PATH);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        title TEXT NOT NULL,
        role TEXT NOT NULL,
        accent_color TEXT NOT NULL,
        shirt_color TEXT NOT NULL,
        hair_color TEXT NOT NULL,
        skin_tone TEXT NOT NULL,
        model TEXT NOT NULL,
        effort TEXT NOT NULL,
        system_prompt TEXT NOT NULL,
        conversation_id TEXT,
        visual_state TEXT NOT NULL,
        target_zone TEXT NOT NULL,
        current_task_id TEXT,
        status_detail TEXT NOT NULL,
        active_tool TEXT,
        collaborating_with TEXT,
        daily_runs INTEGER NOT NULL DEFAULT 0,
        max_daily_runs INTEGER NOT NULL DEFAULT 30,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        last_active_at TEXT
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT NOT NULL,
        assignee_id TEXT,
        created_by TEXT NOT NULL,
        parent_task_id TEXT,
        depth INTEGER NOT NULL DEFAULT 0,
        result_summary TEXT,
        deliverable_paths TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS questions (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        task_id TEXT,
        question TEXT NOT NULL,
        options TEXT NOT NULL DEFAULT '[]',
        urgency TEXT NOT NULL DEFAULT 'normal',
        status TEXT NOT NULL DEFAULT 'pending',
        answer TEXT,
        created_at TEXT NOT NULL,
        answered_at TEXT
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        from_id TEXT NOT NULL,
        from_name TEXT NOT NULL,
        to_id TEXT,
        channel TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY,
        agent_id TEXT,
        kind TEXT NOT NULL,
        summary TEXT NOT NULL,
        detail TEXT,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS deliveries (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        task_title TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        agent_title TEXT NOT NULL,
        agent_accent TEXT NOT NULL,
        agent_shirt_color TEXT NOT NULL,
        summary TEXT NOT NULL,
        deliverable_paths TEXT NOT NULL DEFAULT '[]',
        delivered_at TEXT NOT NULL,
        opened INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  private seedDefaults() {
    const existingSettings = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('company') as { value: string } | undefined;

    if (!existingSettings) {
      this.saveSettings(DEFAULT_SETTINGS);
    }

    const agentCount = this.db.prepare('SELECT COUNT(*) as c FROM agents').get() as { c: number };
    if (agentCount.c === 0) {
      const insert = this.db.prepare(`
        INSERT INTO agents (
          id, name, title, role, accent_color, shirt_color, hair_color, skin_tone,
          model, effort, system_prompt, conversation_id, visual_state, target_zone,
          current_task_id, status_detail, active_tool, collaborating_with,
          daily_runs, max_daily_runs, total_tokens, last_active_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of INITIAL_AGENTS) {
        insert.run(
          a.id,
          a.name,
          a.title,
          a.role,
          a.accentColor,
          a.shirtColor,
          a.hairColor,
          a.skinTone,
          a.model,
          a.effort,
          a.systemPrompt,
          a.conversationId,
          a.visualState,
          a.targetZone,
          a.currentTaskId,
          a.statusDetail,
          a.activeTool,
          a.collaboratingWith,
          a.dailyRuns,
          a.maxDailyRuns,
          a.totalTokens,
          null
        );
      }
    } else {
      // Reset transient working states on clean server boot so nobody stays stuck mid-run
      this.db.exec(`
        UPDATE agents
        SET visual_state = CASE
          WHEN visual_state IN ('WORKING', 'THINKING', 'WALKING', 'TASK_RECEIVED', 'COLLABORATING', 'DELIVERING', 'TASK_FINISHED') THEN 'IDLE'
          ELSE visual_state
        END,
        active_tool = NULL,
        collaborating_with = NULL
      `);

      // Auto-sync any previously stored contradictory (model, effort) pairs
      for (const a of this.getAgents()) {
        const encoded = extractEffortFromModelId(a.model);
        if (encoded && encoded !== a.effort) {
          this.updateAgent(a.id, { effort: encoded });
        }
      }
    }

    const taskCount = this.db.prepare('SELECT COUNT(*) as c FROM tasks').get() as { c: number };
    if (taskCount.c === 0) {
      this.createTask({
        title: 'Draft PulseBoard MVP Product Spec',
        description:
          'Write a crisp 1-page PRD in docs/prd.md covering core user stories, MVP scope, and milestone tasks for Engineering, Design, and QA.',
        priority: 'high',
        assigneeId: 'pm',
        createdBy: 'ceo',
        status: 'assigned',
      });
      this.createTask({
        title: 'Create PulseBoard Design Tokens & Visual Direction',
        description:
          'Define brand palette, typography scale, and layout principles in design/design-system.md for our focus dashboard.',
        priority: 'medium',
        assigneeId: 'designer',
        createdBy: 'ceo',
        status: 'backlog',
      });
      this.createTask({
        title: 'Scaffold Core Dashboard Prototype',
        description:
          'Build an initial standalone interactive HTML/CSS/JS prototype of PulseBoard inside app/index.html.',
        priority: 'medium',
        assigneeId: 'engineer',
        createdBy: 'ceo',
        status: 'backlog',
      });
      this.createTask({
        title: 'Author MVP Quality & Edge-Case Checklist',
        description:
          'Create qa/test-plan.md outlining functional, accessibility, and performance verification criteria for PulseBoard.',
        priority: 'low',
        assigneeId: 'qa',
        createdBy: 'ceo',
        status: 'backlog',
      });
    }

    const msgCount = this.db.prepare('SELECT COUNT(*) as c FROM messages').get() as { c: number };
    if (msgCount.c === 0) {
      this.createMessage({
        fromId: 'pm',
        fromName: 'Maya Chen',
        toId: null,
        channel: 'general',
        content:
          'Good morning team! Office is open and the PulseBoard starter backlog is on the board. Click "Run Standup" or assign any task to get us moving!',
      });
    }
  }

  getSettings(): CompanySettings {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('company') as { value: string } | undefined;
    if (!row) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) };
  }

  saveSettings(partial: Partial<CompanySettings>): CompanySettings {
    const merged: CompanySettings = { ...this.getSettings(), ...partial };
    this.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('company', JSON.stringify(merged));
    return merged;
  }

  getRecentWorkspaces(): string[] {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('recent_workspaces') as { value: string } | undefined;
    if (!row) return [DEFAULT_WORKSPACE_DIR];
    try {
      const arr = JSON.parse(row.value) as unknown;
      return Array.isArray(arr) ? arr.map(String).filter(Boolean) : [DEFAULT_WORKSPACE_DIR];
    } catch {
      return [DEFAULT_WORKSPACE_DIR];
    }
  }

  addRecentWorkspace(dirPath: string): string[] {
    const normalized = path.resolve(dirPath);
    const next = [normalized, ...this.getRecentWorkspaces().filter((p) => p !== normalized)].slice(0, 8);
    this.db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('recent_workspaces', JSON.stringify(next));
    return next;
  }

  private mapAgent(row: Record<string, unknown>): AgentProfile {
    return {
      id: String(row.id),
      name: String(row.name),
      title: String(row.title),
      role: row.role as AgentRole,
      accentColor: String(row.accent_color),
      shirtColor: String(row.shirt_color),
      hairColor: String(row.hair_color),
      skinTone: String(row.skin_tone),
      model: String(row.model),
      effort: row.effort as AgentProfile['effort'],
      systemPrompt: String(row.system_prompt),
      conversationId: row.conversation_id ? String(row.conversation_id) : null,
      visualState: row.visual_state as AgentProfile['visualState'],
      targetZone: row.target_zone as OfficeZone,
      currentTaskId: row.current_task_id ? String(row.current_task_id) : null,
      statusDetail: String(row.status_detail),
      activeTool: row.active_tool ? String(row.active_tool) : null,
      collaboratingWith: row.collaborating_with ? String(row.collaborating_with) : null,
      dailyRuns: Number(row.daily_runs),
      maxDailyRuns: Number(row.max_daily_runs),
      totalTokens: Number(row.total_tokens),
      lastActiveAt: row.last_active_at ? String(row.last_active_at) : null,
    };
  }

  getAgents(): AgentProfile[] {
    const rows = this.db.prepare('SELECT * FROM agents ORDER BY rowid ASC').all() as Record<string, unknown>[];
    return rows.map((r) => this.mapAgent(r));
  }

  getAgent(id: string): AgentProfile | null {
    const row = this.db.prepare('SELECT * FROM agents WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapAgent(row) : null;
  }

  updateAgent(id: string, patch: Partial<AgentProfile>): AgentProfile | null {
    const current = this.getAgent(id);
    if (!current) return null;
    const next: AgentProfile = { ...current, ...patch };
    this.db
      .prepare(`
        UPDATE agents SET
          name = ?, title = ?, model = ?, effort = ?, system_prompt = ?,
          conversation_id = ?, visual_state = ?, target_zone = ?,
          current_task_id = ?, status_detail = ?, active_tool = ?,
          collaborating_with = ?, daily_runs = ?, max_daily_runs = ?,
          total_tokens = ?, last_active_at = ?
        WHERE id = ?
      `)
      .run(
        next.name,
        next.title,
        next.model,
        next.effort,
        next.systemPrompt,
        next.conversationId,
        next.visualState,
        next.targetZone,
        next.currentTaskId,
        next.statusDetail,
        next.activeTool,
        next.collaboratingWith,
        next.dailyRuns,
        next.maxDailyRuns,
        next.totalTokens,
        next.lastActiveAt,
        id
      );
    return next;
  }

  private mapTask(row: Record<string, unknown>): TaskItem {
    return {
      id: String(row.id),
      title: String(row.title),
      description: String(row.description),
      status: row.status as TaskStatus,
      priority: row.priority as TaskPriority,
      assigneeId: row.assignee_id ? String(row.assignee_id) : null,
      createdBy: String(row.created_by),
      parentTaskId: row.parent_task_id ? String(row.parent_task_id) : null,
      depth: Number(row.depth),
      resultSummary: row.result_summary ? String(row.result_summary) : null,
      deliverablePaths: JSON.parse(String(row.deliverable_paths || '[]')),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  getTasks(): TaskItem[] {
    const rows = this.db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all() as Record<string, unknown>[];
    return rows.map((r) => this.mapTask(r));
  }

  getTask(id: string): TaskItem | null {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapTask(row) : null;
  }

  createTask(input: {
    title: string;
    description: string;
    priority?: TaskPriority;
    assigneeId?: string | null;
    createdBy?: string;
    status?: TaskStatus;
    parentTaskId?: string | null;
    depth?: number;
  }): TaskItem {
    const now = new Date().toISOString();
    const id = `task_${crypto.randomBytes(4).toString('hex')}`;
    const status: TaskStatus = input.status ?? (input.assigneeId ? 'assigned' : 'backlog');
    const priority: TaskPriority = input.priority ?? 'medium';
    const assigneeId = input.assigneeId ?? null;
    const createdBy = input.createdBy ?? 'ceo';
    const parentTaskId = input.parentTaskId ?? null;
    const depth = input.depth ?? 0;

    this.db
      .prepare(`
        INSERT INTO tasks (
          id, title, description, status, priority, assignee_id, created_by,
          parent_task_id, depth, result_summary, deliverable_paths, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '[]', ?, ?)
      `)
      .run(id, input.title, input.description, status, priority, assigneeId, createdBy, parentTaskId, depth, now, now);

    return this.getTask(id)!;
  }

  updateTask(id: string, patch: Partial<TaskItem>): TaskItem | null {
    const current = this.getTask(id);
    if (!current) return null;
    const now = new Date().toISOString();
    const next: TaskItem = { ...current, ...patch, updatedAt: now };
    this.db
      .prepare(`
        UPDATE tasks SET
          title = ?, description = ?, status = ?, priority = ?, assignee_id = ?,
          result_summary = ?, deliverable_paths = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        next.title,
        next.description,
        next.status,
        next.priority,
        next.assigneeId,
        next.resultSummary,
        JSON.stringify(next.deliverablePaths),
        next.updatedAt,
        id
      );
    return next;
  }

  deleteTask(id: string): boolean {
    const res = this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  private mapQuestion(row: Record<string, unknown>): AgentQuestion {
    return {
      id: String(row.id),
      agentId: String(row.agent_id),
      taskId: row.task_id ? String(row.task_id) : null,
      question: String(row.question),
      options: JSON.parse(String(row.options || '[]')),
      urgency: row.urgency as AgentQuestion['urgency'],
      status: row.status as AgentQuestion['status'],
      answer: row.answer ? String(row.answer) : null,
      createdAt: String(row.created_at),
      answeredAt: row.answered_at ? String(row.answered_at) : null,
    };
  }

  getQuestions(): AgentQuestion[] {
    const rows = this.db.prepare('SELECT * FROM questions ORDER BY created_at DESC').all() as Record<string, unknown>[];
    return rows.map((r) => this.mapQuestion(r));
  }

  getQuestion(id: string): AgentQuestion | null {
    const row = this.db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapQuestion(row) : null;
  }

  createQuestion(input: {
    agentId: string;
    taskId?: string | null;
    question: string;
    options?: string[];
    urgency?: 'low' | 'normal' | 'high';
  }): AgentQuestion {
    const id = `q_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO questions (id, agent_id, task_id, question, options, urgency, status, answer, created_at, answered_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, ?, NULL)
      `)
      .run(
        id,
        input.agentId,
        input.taskId ?? null,
        input.question,
        JSON.stringify(input.options ?? []),
        input.urgency ?? 'normal',
        now
      );
    return this.getQuestion(id)!;
  }

  answerQuestion(id: string, answer: string): AgentQuestion | null {
    const q = this.getQuestion(id);
    if (!q) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE questions SET status = 'answered', answer = ?, answered_at = ? WHERE id = ?`)
      .run(answer, now, id);
    return this.getQuestion(id)!;
  }

  private mapMessage(row: Record<string, unknown>): CompanyMessage {
    return {
      id: String(row.id),
      fromId: String(row.from_id),
      fromName: String(row.from_name),
      toId: row.to_id ? String(row.to_id) : null,
      channel: row.channel as CompanyMessage['channel'],
      content: String(row.content),
      createdAt: String(row.created_at),
    };
  }

  getMessages(limit = 60): CompanyMessage[] {
    const rows = this.db
      .prepare('SELECT * FROM messages ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapMessage(r)).reverse();
  }

  createMessage(input: {
    fromId: string;
    fromName: string;
    toId?: string | null;
    channel: CompanyMessage['channel'];
    content: string;
  }): CompanyMessage {
    const id = `msg_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO messages (id, from_id, from_name, to_id, channel, content, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(id, input.fromId, input.fromName, input.toId ?? null, input.channel, input.content, now);
    return {
      id,
      fromId: input.fromId,
      fromName: input.fromName,
      toId: input.toId ?? null,
      channel: input.channel,
      content: input.content,
      createdAt: now,
    };
  }

  getActivities(limit = 80): ActivityEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM activities ORDER BY timestamp DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows
      .map((r) => ({
        id: String(r.id),
        agentId: r.agent_id ? String(r.agent_id) : null,
        kind: r.kind as ActivityEvent['kind'],
        summary: String(r.summary),
        detail: r.detail ? String(r.detail) : undefined,
        timestamp: String(r.timestamp),
      }))
      .reverse();
  }

  recordActivity(input: Omit<ActivityEvent, 'id' | 'timestamp'>): ActivityEvent {
    const id = `act_${crypto.randomBytes(4).toString('hex')}`;
    const timestamp = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO activities (id, agent_id, kind, summary, detail, timestamp)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(id, input.agentId, input.kind, input.summary, input.detail ?? null, timestamp);
    return { id, ...input, timestamp };
  }

  private mapDelivery(row: Record<string, unknown>): WorkDelivery {
    return {
      id: String(row.id),
      taskId: row.task_id ? String(row.task_id) : null,
      taskTitle: String(row.task_title),
      agentId: String(row.agent_id),
      agentName: String(row.agent_name),
      agentTitle: String(row.agent_title),
      agentAccent: String(row.agent_accent),
      agentShirtColor: String(row.agent_shirt_color),
      summary: String(row.summary),
      deliverablePaths: JSON.parse(String(row.deliverable_paths || '[]')),
      deliveredAt: String(row.delivered_at),
      opened: Boolean(row.opened),
    };
  }

  getDeliveries(limit = 30): WorkDelivery[] {
    const rows = this.db
      .prepare('SELECT * FROM deliveries ORDER BY delivered_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapDelivery(r));
  }

  createDelivery(input: Omit<WorkDelivery, 'id' | 'deliveredAt' | 'opened'>): WorkDelivery {
    const id = `del_${crypto.randomBytes(4).toString('hex')}`;
    const deliveredAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO deliveries (
          id, task_id, task_title, agent_id, agent_name, agent_title,
          agent_accent, agent_shirt_color, summary, deliverable_paths, delivered_at, opened
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `)
      .run(
        id,
        input.taskId,
        input.taskTitle,
        input.agentId,
        input.agentName,
        input.agentTitle,
        input.agentAccent,
        input.agentShirtColor,
        input.summary,
        JSON.stringify(input.deliverablePaths),
        deliveredAt
      );
    return {
      id,
      ...input,
      deliveredAt,
      opened: false,
    };
  }

  markDeliveryOpened(id: string): WorkDelivery | null {
    this.db.prepare('UPDATE deliveries SET opened = 1 WHERE id = ?').run(id);
    const row = this.db.prepare('SELECT * FROM deliveries WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapDelivery(row) : null;
  }
}
