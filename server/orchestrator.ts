import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ActivityEvent,
  AgentProfile,
  AgentQuestion,
  CompanyMessage,
  CompanySettings,
  CompanySnapshot,
  OfficeZone,
  RunnerMode,
  ServerWsMessage,
  TaskItem,
  WorkDelivery,
  WorkspaceBrowseEntry,
  WorkspaceFileContent,
  WorkspaceFileEntry,
  WorkspaceInfo,
} from '../shared/types.js';
import { classifyFile } from '../shared/fileTypes.js';
import { normalizeAgentModelAndEffort } from '../shared/models.js';
import { CompanyStore, DEFAULT_WORKSPACE_DIR } from './db.js';
import {
  buildAgentFromSpec,
  describeRoster,
  deskZone,
  findByStyle,
  getLeadAgent,
  isWorkStyle,
  planTeam,
  MAX_EMPLOYEES,
  validateEmployeeSpec,
  WORK_STYLES,
  type EmployeeSpec,
} from '../shared/company.js';
import { checkAgyAvailable, FALLBACK_MODELS, listAgyModels, runAgyTurn } from './agyRunner.js';
import { checkClaudeAvailable, CLAUDE_MODELS, runClaudeTurn } from './claudeRunner.js';
import { runDemoTurn, type RunnerCallbacks, type StructuredTurnResult } from './demoRunner.js';

const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class CompanyOrchestrator {
  public readonly store: CompanyStore;
  private listeners = new Set<(msg: ServerWsMessage) => void>();
  private busyAgents = new Set<string>();
  private agyModels: Array<{ id: string; label: string }> = FALLBACK_MODELS;
  private availableModels: Array<{ id: string; label: string }> = [];
  private agyAvailable = false;
  private claudeAvailable = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private standupCheckTimer: ReturnType<typeof setInterval> | null = null;
  private lastStandupDate: string | null = null;
  private lastHeartbeatSignature: string | null = null;

  constructor(store: CompanyStore) {
    this.store = store;
    fs.mkdirSync(DEFAULT_WORKSPACE_DIR, { recursive: true });
    const configuredDir = this.getWorkspaceDir();
    if (!fs.existsSync(configuredDir)) {
      fs.mkdirSync(DEFAULT_WORKSPACE_DIR, { recursive: true });
    }
  }

  private getModelsForMode(mode: RunnerMode): Array<{ id: string; label: string }> {
    if (mode === 'claude' || (!this.agyAvailable && this.claudeAvailable)) {
      return CLAUDE_MODELS;
    }
    return this.agyAvailable ? this.agyModels : FALLBACK_MODELS;
  }

  async init() {
    [this.agyAvailable, this.claudeAvailable] = await Promise.all([
      checkAgyAvailable(),
      checkClaudeAvailable(),
    ]);
    this.agyModels = this.agyAvailable ? await listAgyModels() : FALLBACK_MODELS;

    const currentSettings = this.store.getSettings();
    let effectiveMode: RunnerMode = currentSettings.runnerMode;
    if (effectiveMode === 'agy' && !this.agyAvailable) {
      effectiveMode = this.claudeAvailable ? 'claude' : 'demo';
      this.store.saveSettings({ runnerMode: effectiveMode });
    } else if (effectiveMode === 'claude' && !this.claudeAvailable) {
      effectiveMode = this.agyAvailable ? 'agy' : 'demo';
      this.store.saveSettings({ runnerMode: effectiveMode });
    }

    this.availableModels = this.getModelsForMode(effectiveMode);

    // Sync all stored agents against discovered model families so model & effort never conflict
    for (const agent of this.store.getAgents()) {
      const synced = normalizeAgentModelAndEffort(this.availableModels, agent.model, agent.effort);
      if (synced.model !== agent.model || synced.effort !== agent.effort) {
        this.store.updateAgent(agent.id, synced);
      }
    }
    this.startSchedulers();
  }

  subscribe(listener: (msg: ServerWsMessage) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private broadcast(msg: ServerWsMessage) {
    for (const fn of this.listeners) {
      try {
        fn(msg);
      } catch {
        // ignore closed listener errors
      }
    }
  }

  getSnapshot(): CompanySnapshot {
    return {
      settings: this.store.getSettings(),
      agents: this.store.getAgents(),
      tasks: this.store.getTasks(),
      questions: this.store.getQuestions(),
      messages: this.store.getMessages(),
      activities: this.store.getActivities(),
      deliveries: this.store.getDeliveries(),
      availableModels: this.availableModels,
      agyAvailable: this.agyAvailable,
      claudeAvailable: this.claudeAvailable,
      workspaceInfo: this.getWorkspaceInfo(),
    };
  }

  getWorkspaceDir(): string {
    const raw = this.store.getSettings().workspacePath?.trim();
    return raw ? path.resolve(raw) : DEFAULT_WORKSPACE_DIR;
  }

  getWorkspaceInfo(): WorkspaceInfo {
    const settings = this.store.getSettings();
    const currentPath = this.getWorkspaceDir();
    const exists = fs.existsSync(currentPath) && fs.statSync(currentPath).isDirectory();
    const fileCount = exists ? this.listWorkspaceFiles().length : 0;
    return {
      currentPath,
      displayName: path.basename(currentPath) || currentPath,
      configured: Boolean(settings.workspaceConfigured),
      defaultPath: DEFAULT_WORKSPACE_DIR,
      homePath: os.homedir(),
      recentPaths: this.store.getRecentWorkspaces(),
      exists,
      fileCount,
    };
  }

  setWorkspaceDir(targetPath: string, createIfMissing = false): WorkspaceInfo {
    const cleaned = targetPath.trim();
    if (!cleaned) {
      throw new Error('Workspace folder path cannot be empty.');
    }
    const expanded = cleaned.startsWith('~/')
      ? path.join(os.homedir(), cleaned.slice(2))
      : cleaned === '~'
        ? os.homedir()
        : cleaned;
    const resolved = path.resolve(expanded);

    if (!fs.existsSync(resolved)) {
      if (createIfMissing) {
        fs.mkdirSync(resolved, { recursive: true });
      } else {
        throw new Error(`Folder does not exist: ${resolved}`);
      }
    }
    if (!fs.statSync(resolved).isDirectory()) {
      throw new Error(`Selected path is not a folder: ${resolved}`);
    }

    const updatedSettings = this.store.saveSettings({
      workspacePath: resolved,
      workspaceConfigured: true,
    });
    this.store.addRecentWorkspace(resolved);
    const info = this.getWorkspaceInfo();
    const files = this.listWorkspaceFiles();
    this.broadcast({ type: 'settings_updated', payload: updatedSettings });
    this.broadcast({ type: 'workspace_updated', payload: { info, files } });
    this.emitActivity({
      agentId: null,
      kind: 'state',
      summary: `Mounted local workspace folder: ${info.displayName}`,
      detail: resolved,
    });
    return info;
  }

  browseDirectory(dirPath?: string): {
    currentPath: string;
    parentPath: string | null;
    entries: WorkspaceBrowseEntry[];
  } {
    const fallback = fs.existsSync(this.getWorkspaceDir()) ? this.getWorkspaceDir() : os.homedir();
    const raw = dirPath?.trim();
    const expanded =
      raw && raw.startsWith('~/')
        ? path.join(os.homedir(), raw.slice(2))
        : raw === '~'
          ? os.homedir()
          : raw || fallback;
    const resolved = path.resolve(expanded);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new Error(`Directory not found: ${resolved}`);
    }

    const entries: WorkspaceBrowseEntry[] = [];
    for (const dirent of fs.readdirSync(resolved, { withFileTypes: true })) {
      if (dirent.name.startsWith('.') || dirent.name === 'node_modules') continue;
      if (dirent.isDirectory()) {
        entries.push({
          name: dirent.name,
          path: path.join(resolved, dirent.name),
          isDirectory: true,
        });
      }
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    const parent = path.dirname(resolved);
    return {
      currentPath: resolved,
      parentPath: parent !== resolved ? parent : null,
      entries,
    };
  }

  createSubfolder(parentPath: string, name: string): string {
    const cleanName = name.trim().replace(/[\\/]+/g, '');
    if (!cleanName || cleanName === '.' || cleanName === '..') {
      throw new Error('Invalid folder name.');
    }
    const base = path.resolve(parentPath);
    if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) {
      throw new Error('Parent directory does not exist.');
    }
    const target = path.join(base, cleanName);
    fs.mkdirSync(target, { recursive: true });
    return target;
  }

  listWorkspaceFiles(): WorkspaceFileEntry[] {
    const rootDir = this.getWorkspaceDir();
    const out: WorkspaceFileEntry[] = [];
    const maxFiles = 400;
    const walk = (dir: string, depth: number) => {
      if (!fs.existsSync(dir) || depth > 7 || out.length >= maxFiles) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (out.length >= maxFiles) break;
        if (
          entry.name.startsWith('.') ||
          entry.name === 'node_modules' ||
          entry.name === 'dist' ||
          entry.name === 'build' ||
          entry.name === '.git'
        ) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else {
          try {
            const stat = fs.statSync(full);
            const rel = path.relative(rootDir, full).split(path.sep).join('/');
            const info = classifyFile(rel);
            out.push({
              path: rel,
              name: entry.name,
              size: stat.size,
              updatedAt: stat.mtime.toISOString(),
              kind: info.kind,
              extension: info.extension,
              mimeType: info.mimeType,
            });
          } catch {
            // ignore unreadable files
          }
        }
      }
    };
    walk(rootDir, 0);
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  resolveWorkspaceFilePath(relPath: string): {
    fullPath: string;
    relPath: string;
    size: number;
    updatedAt: string;
    info: ReturnType<typeof classifyFile>;
  } | null {
    const rootDir = this.getWorkspaceDir();
    const cleanRel = relPath.replace(/^\/+/, '');
    const resolved = path.resolve(rootDir, cleanRel);
    if (!resolved.startsWith(rootDir + path.sep) && resolved !== rootDir) {
      return null;
    }
    if (!fs.existsSync(resolved)) return null;
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) return null;
    const normalizedRel = path.relative(rootDir, resolved).split(path.sep).join('/');
    return {
      fullPath: resolved,
      relPath: normalizedRel,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
      info: classifyFile(normalizedRel),
    };
  }

  readWorkspaceFile(relPath: string): WorkspaceFileContent | null {
    const resolved = this.resolveWorkspaceFilePath(relPath);
    if (!resolved) return null;
    const { fullPath, relPath: normRel, size, updatedAt, info } = resolved;
    let content: string | null = null;
    if (info.isText && size <= MAX_TEXT_PREVIEW_BYTES) {
      content = fs.readFileSync(fullPath, 'utf8');
    } else if (info.isText && size > MAX_TEXT_PREVIEW_BYTES) {
      const fd = fs.openSync(fullPath, 'r');
      const buf = Buffer.alloc(MAX_TEXT_PREVIEW_BYTES);
      const bytesRead = fs.readSync(fd, buf, 0, MAX_TEXT_PREVIEW_BYTES, 0);
      fs.closeSync(fd);
      content = buf.toString('utf8', 0, bytesRead) + '\n\n... [Preview truncated at 512 KB] ...';
    }
    const encodedSegments = normRel.split('/').map(encodeURIComponent).join('/');
    return {
      path: normRel,
      name: path.basename(normRel),
      size,
      updatedAt,
      kind: info.kind,
      extension: info.extension,
      mimeType: info.mimeType,
      content,
      rawUrl: `/api/workspace/raw?path=${encodeURIComponent(normRel)}`,
      siteUrl: info.kind === 'website' ? `/api/workspace/site/${encodedSegments}` : null,
    };
  }

  acknowledgeDelivery(deliveryId: string): WorkDelivery | null {
    const delivery = this.store.markDeliveryOpened(deliveryId);
    if (!delivery) return null;
    const agent = this.store.getAgent(delivery.agentId);
    if (agent && agent.visualState === 'DELIVERING' && !this.busyAgents.has(agent.id)) {
      this.setAgentState(agent.id, {
        visualState: 'TASK_FINISHED',
        targetZone: 'ceo_desk',
        statusDetail: 'Handed the work to you',
      });
      const nextZone: OfficeZone = Math.random() < 0.35 ? 'coffee_lounge' : deskZone(agent.id);
      setTimeout(() => {
        if (this.busyAgents.has(agent.id)) return;
        const curr = this.store.getAgent(agent.id);
        if (curr && curr.visualState === 'TASK_FINISHED') {
          this.setAgentState(agent.id, {
            visualState: 'IDLE',
            targetZone: nextZone,
            statusDetail: nextZone === 'coffee_lounge' ? 'Grabbing a celebratory coffee' : 'Ready for next task',
          });
        }
      }, 3200);
    }
    return delivery;
  }

  private emitActivity(input: Omit<ActivityEvent, 'id' | 'timestamp'>) {
    const act = this.store.recordActivity(input);
    this.broadcast({ type: 'activity', payload: act });
    return act;
  }

  private resetRunsIfNewDay() {
    if (!this.store.resetDailyRunsIfNewDay()) return;
    for (const agent of this.store.getAgents()) this.broadcast({ type: 'agent_updated', payload: agent });
  }

  private setAgentState(agentId: string, patch: Partial<AgentProfile>): AgentProfile | null {
    const updated = this.store.updateAgent(agentId, {
      ...patch,
      lastActiveAt: new Date().toISOString(),
    });
    if (updated) {
      this.broadcast({ type: 'agent_updated', payload: updated });
    }
    return updated;
  }

  updateSettings(patch: Partial<CompanySettings>): CompanySettings {
    const prev = this.store.getSettings();
    const updated = this.store.saveSettings(patch);
    if (patch.runnerMode && patch.runnerMode !== prev.runnerMode) {
      this.availableModels = this.getModelsForMode(updated.runnerMode);
      for (const agent of this.store.getAgents()) {
        const synced = normalizeAgentModelAndEffort(this.availableModels, agent.model, agent.effort);
        if (synced.model !== agent.model || synced.effort !== agent.effort) {
          this.store.updateAgent(agent.id, synced);
        }
      }
      this.broadcast({ type: 'snapshot', payload: this.getSnapshot() });
    } else {
      this.broadcast({ type: 'settings_updated', payload: updated });
    }
    this.startSchedulers();
    return updated;
  }

  /** Edits an employee. Only profile/config fields are accepted; runtime state stays server-owned. */
  updateAgentConfig(agentId: string, raw: Record<string, unknown>): AgentProfile | null {
    const existing = this.store.getAgent(agentId);
    if (!existing) return null;
    const patch: Partial<AgentProfile> = {};
    const text = (key: string, max: number) => {
      const v = raw[key];
      if (v === undefined) return undefined;
      if (typeof v !== 'string' || v.length > max) throw new Error(`Invalid ${key}`);
      return v.trim();
    };
    const name = text('name', 60);
    if (name !== undefined) {
      if (!name) throw new Error('Name cannot be empty');
      patch.name = name;
    }
    const title = text('title', 80);
    if (title !== undefined) patch.title = title || WORK_STYLES[existing.role].label;
    const department = text('department', 60);
    if (department !== undefined) patch.department = department;
    const systemPrompt = text('systemPrompt', 4000);
    if (systemPrompt !== undefined) patch.systemPrompt = systemPrompt;
    for (const key of ['accentColor', 'shirtColor', 'hairColor', 'skinTone'] as const) {
      const v = raw[key];
      if (v === undefined) continue;
      if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`Invalid ${key}`);
      patch[key] = v;
    }
    if (raw.role !== undefined) {
      if (!isWorkStyle(raw.role)) throw new Error('Invalid work style');
      patch.role = raw.role;
    }
    if (raw.maxDailyRuns !== undefined) {
      const n = Number(raw.maxDailyRuns);
      if (!Number.isInteger(n) || n < 1 || n > 500) throw new Error('Daily run limit must be 1–500');
      patch.maxDailyRuns = n;
    }
    if (raw.model !== undefined || raw.effort !== undefined) {
      const synced = normalizeAgentModelAndEffort(
        this.availableModels,
        typeof raw.model === 'string' ? raw.model : existing.model,
        (typeof raw.effort === 'string' ? raw.effort : existing.effort) as AgentProfile['effort'],
        raw.effort !== undefined && raw.model === undefined
      );
      patch.model = synced.model;
      patch.effort = synced.effort;
    }
    const updated = this.store.updateAgent(agentId, patch);
    if (updated) {
      this.broadcast({ type: 'agent_updated', payload: updated });
    }
    return updated;
  }

  private defaultsForNewHire() {
    const lead = getLeadAgent(this.store.getAgents());
    const fallback = this.availableModels[0]?.id ?? this.store.getSettings().defaultModel;
    return normalizeAgentModelAndEffort(this.availableModels, lead?.model ?? fallback, lead?.effort ?? 'medium');
  }

  hireEmployee(spec: EmployeeSpec): AgentProfile {
    const err = validateEmployeeSpec(spec);
    if (err) throw new Error(err);
    const agents = this.store.getAgents();
    if (agents.length >= MAX_EMPLOYEES) {
      throw new Error(`The office has room for ${MAX_EMPLOYEES} people. Remove someone first.`);
    }
    const agent = buildAgentFromSpec(
      { ...spec, id: undefined },
      agents.length,
      new Set(agents.map((a) => a.id)),
      this.defaultsForNewHire()
    );
    this.store.insertAgent(agent);
    this.broadcast({ type: 'snapshot', payload: this.getSnapshot() });
    this.emitActivity({ agentId: agent.id, kind: 'state', summary: `${agent.name} joined as ${agent.title}` });
    return agent;
  }

  removeEmployee(agentId: string) {
    const agents = this.store.getAgents();
    const agent = agents.find((a) => a.id === agentId);
    if (!agent) throw new Error('Employee not found');
    if (agents.length <= 1) throw new Error('A company needs at least one employee.');
    if (this.busyAgents.has(agentId)) {
      throw new Error(`${agent.name} is in the middle of something. Try again when they finish.`);
    }
    this.store.deleteAgent(agentId);
    const lead = getLeadAgent(this.store.getAgents());
    this.store.reassignOpenTasks(agentId, lead?.id ?? null);
    this.broadcast({ type: 'snapshot', payload: this.getSnapshot() });
    this.emitActivity({ agentId: null, kind: 'state', summary: `${agent.name} left the company` });
  }

  /** Replaces the whole team (and optionally the company name/mission). Open tasks go to the new lead. */
  rebuildCompany(input: { companyName?: unknown; mission?: unknown; employees?: unknown }) {
    const employees = input.employees;
    if (!Array.isArray(employees) || employees.length === 0) {
      throw new Error('Add at least one employee.');
    }
    if (employees.length > MAX_EMPLOYEES) {
      throw new Error(`The office has room for ${MAX_EMPLOYEES} people.`);
    }
    for (const spec of employees) {
      const err = validateEmployeeSpec(spec);
      if (err) throw new Error(err);
    }
    if (this.busyAgents.size > 0) {
      throw new Error('Wait for everyone to finish their current work before reorganising the company.');
    }
    const specs = employees as EmployeeSpec[];
    const settingsPatch: Partial<CompanySettings> = {};
    if (typeof input.companyName === 'string' && input.companyName.trim()) {
      settingsPatch.companyName = input.companyName.trim().slice(0, 80);
    }
    if (typeof input.mission === 'string' && input.mission.trim()) {
      settingsPatch.mission = input.mission.trim().slice(0, 2000);
    }

    const before = this.store.getAgents();
    const next = planTeam(before, specs, this.defaultsForNewHire());

    for (const a of before) this.store.deleteAgent(a.id);
    for (const a of next) this.store.insertAgent(a);
    const lead = getLeadAgent(next);
    for (const a of before) {
      if (!next.some((n) => n.id === a.id)) this.store.reassignOpenTasks(a.id, lead?.id ?? null);
    }
    if (Object.keys(settingsPatch).length > 0) this.store.saveSettings(settingsPatch);
    this.broadcast({ type: 'snapshot', payload: this.getSnapshot() });
    this.emitActivity({ agentId: null, kind: 'state', summary: `Company reorganised: ${next.length} employees` });
  }

  isAgentBusy(agentId: string): boolean {
    return this.busyAgents.has(agentId);
  }

  private leadId(): string | null {
    return getLeadAgent(this.store.getAgents())?.id ?? null;
  }

  /** Map a model-supplied teammate reference (id, name or work style) onto a real employee id. */
  private resolveTeammate(ref: string): string | null {
    const agents = this.store.getAgents();
    const r = ref.trim().toLowerCase();
    if (!r) return null;
    return (
      agents.find((a) => a.id === r)?.id ??
      agents.find((a) => a.name.toLowerCase() === r || a.name.split(' ')[0].toLowerCase() === r)?.id ??
      agents.find((a) => a.role === r)?.id ??
      null
    );
  }

  createTask(input: {
    title: string;
    description: string;
    priority?: TaskItem['priority'];
    assigneeId?: string | null;
    createdBy?: string;
    parentTaskId?: string | null;
    depth?: number;
    startNow?: boolean;
  }): TaskItem {
    const task = this.store.createTask({
      title: input.title,
      description: input.description,
      priority: input.priority ?? 'medium',
      assigneeId: input.assigneeId ?? this.leadId(),
      createdBy: input.createdBy ?? 'ceo',
      status: input.assigneeId ? 'assigned' : 'backlog',
      parentTaskId: input.parentTaskId ?? null,
      depth: input.depth ?? 0,
    });
    this.broadcast({ type: 'task_updated', payload: task });
    this.emitActivity({
      agentId: task.assigneeId,
      kind: 'task',
      summary: `New task created: "${task.title}"`,
      detail: `Assigned to ${task.assigneeId ?? 'unassigned'} by ${task.createdBy}`,
    });

    if (input.startNow && task.assigneeId && !this.busyAgents.has(task.assigneeId)) {
      void this.executeTask(task.id);
    }
    return task;
  }

  async executeTask(taskId: string, extraInstruction?: string) {
    const task = this.store.getTask(taskId);
    if (!task) throw new Error('Task not found');
    const agentId = task.assigneeId ?? this.leadId();
    if (!agentId) throw new Error('No employees to do this task');
    const agent = this.store.getAgent(agentId);
    if (!agent) throw new Error('Assigned agent not found');
    if (this.busyAgents.has(agentId)) {
      throw new Error(`${agent.name} is currently busy with another task.`);
    }
    this.resetRunsIfNewDay();
    if ((this.store.getAgent(agentId) ?? agent).dailyRuns >= agent.maxDailyRuns) {
      throw new Error(`${agent.name} reached their daily run budget (${agent.maxDailyRuns}).`);
    }

    this.busyAgents.add(agentId);

    try {
      // Phase 1: TASK_RECEIVED -> agent walks to the Kanban Task Board to pick up the ticket!
      const updatedTask = this.store.updateTask(task.id, { status: 'in_progress', assigneeId: agentId })!;
      this.broadcast({ type: 'task_updated', payload: updatedTask });

      this.setAgentState(agentId, {
        visualState: 'TASK_RECEIVED',
        targetZone: 'task_board',
        currentTaskId: task.id,
        statusDetail: `Picking up: ${task.title}`,
        activeTool: null,
        collaboratingWith: null,
      });
      this.emitActivity({
        agentId,
        kind: 'state',
        summary: `${agent.name} received "${task.title}"`,
      });

      // Give the 3D character a moment to visibly walk toward the Kanban board
      await sleep(1600);

      // Phase 2: Walk back to own desk and start THINKING
      this.setAgentState(agentId, {
        visualState: 'THINKING',
        targetZone: deskZone(agent.id),
        statusDetail: `Planning: ${task.title}`,
      });

      const prompt = this.buildTaskPrompt(agent, updatedTask, extraInstruction);
      await this.runAndApplyTurn({
        agent,
        task: updatedTask,
        prompt,
        isResume: Boolean(extraInstruction),
        ceoAnswer: extraInstruction,
      });
    } finally {
      this.busyAgents.delete(agentId);
    }
  }

  async chatWithAgent(agentId: string, message: string) {
    const agent = this.store.getAgent(agentId);
    if (!agent) throw new Error('Agent not found');
    if (this.busyAgents.has(agentId)) {
      throw new Error(`${agent.name} is currently busy.`);
    }

    const userMsg = this.store.createMessage({
      fromId: 'ceo',
      fromName: 'CEO (You)',
      toId: agentId,
      channel: 'dm',
      content: message,
    });
    this.broadcast({ type: 'message_created', payload: userMsg });

    this.busyAgents.add(agentId);
    try {
      this.setAgentState(agentId, {
        visualState: 'THINKING',
        targetZone: deskZone(agent.id),
        statusDetail: 'Replying to you',
        activeTool: null,
      });

      const prompt = this.buildDirectChatPrompt(agent, message);
      await this.runAndApplyTurn({
        agent,
        task: null,
        prompt,
        replyToCeo: true,
      });
    } finally {
      this.busyAgents.delete(agentId);
    }
  }

  async answerQuestion(questionId: string, answer: string): Promise<AgentQuestion> {
    const q = this.store.answerQuestion(questionId, answer);
    if (!q) throw new Error('Question not found');
    this.broadcast({ type: 'question_answered', payload: q });

    this.emitActivity({
      agentId: q.agentId,
      kind: 'question',
      summary: `You answered ${this.store.getAgent(q.agentId)?.name ?? 'a former employee'}'s question`,
      detail: answer,
    });

    const agent = this.store.getAgent(q.agentId);
    const msg = this.store.createMessage({
      fromId: 'ceo',
      fromName: 'CEO (You)',
      toId: q.agentId,
      channel: 'dm',
      content: `Re: "${q.question}" -> ${answer}`,
    });
    this.broadcast({ type: 'message_created', payload: msg });

    if (q.taskId && agent && !this.busyAgents.has(agent.id)) {
      void this.executeTask(
        q.taskId,
        `The CEO answered your question ("${q.question}") with: "${answer}". Continue and finish the task now.`
      );
    } else if (agent && !this.busyAgents.has(agent.id)) {
      this.setAgentState(agent.id, {
        visualState: 'IDLE',
        targetZone: deskZone(agent.id),
        statusDetail: 'Got your answer',
      });
    }

    return q;
  }

  async runDailyStandup() {
    const pm = getLeadAgent(this.store.getAgents());
    if (!pm) return;
    if (this.busyAgents.has(pm.id)) {
      throw new Error(`${pm.name} is busy right now.`);
    }

    // Gather all idle agents to the Meeting Room for the standup huddle!
    const allAgents = this.store.getAgents();
    for (const a of allAgents) {
      if (!this.busyAgents.has(a.id)) {
        this.setAgentState(a.id, {
          visualState: 'COLLABORATING',
          targetZone: 'meeting_room',
          statusDetail: 'In the team meeting',
          collaboratingWith: pm.id,
        });
      }
    }

    this.emitActivity({
      agentId: pm.id,
      kind: 'ritual',
      summary: 'Team meeting started in the meeting area',
    });

    this.busyAgents.add(pm.id);
    try {
      await sleep(1800);
      const prompt = this.buildStandupPrompt(pm);
      await this.runAndApplyTurn({
        agent: pm,
        task: null,
        prompt,
        isStandup: true,
        stayInMeetingRoom: true,
      });

      // Return non-busy teammates from meeting room cleanly
      for (const a of this.store.getAgents()) {
        if (a.id !== pm.id && !this.busyAgents.has(a.id) && a.visualState === 'COLLABORATING') {
          this.setAgentState(a.id, {
            visualState: 'IDLE',
            targetZone: deskZone(a.id),
            statusDetail: 'Back at desk after standup',
            collaboratingWith: null,
          });
        }
      }

      // If autopilot is on, immediately kick off newly assigned tasks for idle teammates
      if (this.store.getSettings().autopilotEnabled) {
        this.dispatchPendingTasks();
      }
    } finally {
      this.busyAgents.delete(pm.id);
    }
  }

  async triggerProactiveHeartbeat(specificAgentId?: string) {
    const agents = this.store.getAgents();
    const candidates = specificAgentId
      ? agents.filter((a) => a.id === specificAgentId)
      : agents.filter((a) => !this.busyAgents.has(a.id) && a.visualState !== 'HAS_QUESTION');

    if (candidates.length === 0) return;

    // First, dispatch any already-assigned tasks waiting for idle agents
    const dispatched = this.dispatchPendingTasks(specificAgentId);
    if (dispatched > 0) return;

    // Skip the paid scan when nothing changed since the last one: it would find the same thing.
    const signature = JSON.stringify([
      this.store.getTasks().map((t) => `${t.id}:${t.status}`),
      this.listWorkspaceFiles().map((f) => `${f.path}:${f.updatedAt}`),
    ]);
    if (!specificAgentId && signature === this.lastHeartbeatSignature) return;
    this.lastHeartbeatSignature = signature;

    // Otherwise pick an idle employee to do a lightweight proactive scan
    this.resetRunsIfNewDay();
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    const chosen = this.store.getAgent(picked.id) ?? picked;
    if (chosen.dailyRuns >= chosen.maxDailyRuns || this.busyAgents.has(chosen.id)) return;

    this.busyAgents.add(chosen.id);
    try {
      this.setAgentState(chosen.id, {
        visualState: 'THINKING',
        targetZone: deskZone(chosen.id),
        statusDetail: 'Proactive check-in: scanning for opportunities...',
      });
      this.emitActivity({
        agentId: chosen.id,
        kind: 'ritual',
        summary: `${chosen.name} started a proactive heartbeat check`,
      });

      const prompt = this.buildHeartbeatPrompt(chosen);
      await this.runAndApplyTurn({
        agent: chosen,
        task: null,
        prompt,
        isHeartbeat: true,
      });
    } finally {
      this.busyAgents.delete(chosen.id);
    }
  }

  /**
   * Plays a rapid, choreographed showcase of all 3D character movements & animations
   * (Receive Task -> Walk to Board -> Type -> Ask Question -> Collaborate -> Celebrate)
   * without touching LLM quota.
   */
  async runAnimationShowcase() {
    const agents = this.store.getAgents();
    if (agents.some((a) => this.busyAgents.has(a.id))) {
      throw new Error('Wait for active agent runs to finish before starting showcase.');
    }
    for (const a of agents) this.busyAgents.add(a.id);

    this.emitActivity({
      agentId: null,
      kind: 'ritual',
      summary: 'Started 3D Office Animation Showcase',
    });

    try {
      // Cast the demo from whoever fills each work style (falls back to the lead).
      const pm = findByStyle(agents, 'pm')!;
      const eng = findByStyle(agents, 'engineer')!;
      const des = findByStyle(agents, 'designer')!;
      const qa = findByStyle(agents, 'qa')!;
      // 1. Maya receives a task and walks to the Kanban Task Board
      this.setAgentState(pm.id, {
        visualState: 'TASK_RECEIVED',
        targetZone: 'task_board',
        statusDetail: 'Grabbing new sprint ticket!',
      });
      // Liam starts typing furiously at dual monitors
      this.setAgentState(eng.id, {
        visualState: 'WORKING',
        targetZone: deskZone(eng.id),
        statusDetail: 'Heads down building',
        activeTool: 'write_file',
      });
      // Sofia walks to CEO desk with a question!
      this.setAgentState(des.id, {
        visualState: 'HAS_QUESTION',
        targetZone: 'ceo_desk',
        statusDetail: 'Waiting on a decision from you',
      });
      // Noah grabs coffee in the lounge
      this.setAgentState(qa.id, {
        visualState: 'IDLE',
        targetZone: 'coffee_lounge',
        statusDetail: 'Grabbing espresso break',
      });

      await sleep(3600);

      // 2. Maya & Noah meet at the Meeting Room to collaborate
      this.setAgentState(pm.id, {
        visualState: 'COLLABORATING',
        targetZone: 'meeting_room',
        statusDetail: `Syncing with ${qa.name.split(' ')[0]}`,
        collaboratingWith: qa.id,
      });
      this.setAgentState(qa.id, {
        visualState: 'COLLABORATING',
        targetZone: 'meeting_room',
        statusDetail: `Syncing with ${pm.name.split(' ')[0]}`,
        collaboratingWith: pm.id,
      });
      // Liam finishes and walks over to hand a physical 3D dossier to the CEO!
      const sampleFiles = this.listWorkspaceFiles();
      const showcaseDeliverables =
        sampleFiles.find((f) => f.kind === 'website')?.path
          ? [sampleFiles.find((f) => f.kind === 'website')!.path, ...sampleFiles.filter((f) => f.kind !== 'website').slice(0, 2).map((f) => f.path)]
          : sampleFiles.slice(0, 2).map((f) => f.path);

      const engAgent = this.store.getAgent(eng.id);
      if (engAgent && showcaseDeliverables.length > 0) {
        const delivery = this.store.createDelivery({
          taskId: null,
          taskTitle: 'Showcase delivery',
          agentId: engAgent.id,
          agentName: engAgent.name,
          agentTitle: engAgent.title,
          agentAccent: engAgent.accentColor,
          agentShirtColor: engAgent.shirtColor,
          summary: 'Fresh build ready for executive inspection — open the 3D folder to preview live!',
          deliverablePaths: showcaseDeliverables,
        });
        this.broadcast({ type: 'work_delivered', payload: delivery });
      }
      this.setAgentState(eng.id, {
        visualState: 'DELIVERING',
        targetZone: 'ceo_desk',
        statusDetail: 'Bringing the finished work to you',
        activeTool: null,
      });
      // Sofia goes back to desk thinking
      this.setAgentState(des.id, {
        visualState: 'THINKING',
        targetZone: deskZone(des.id),
        statusDetail: 'Refining the details...',
      });

      await sleep(4200);

      // 3. Everyone celebrates or settles back to desks / lounge
      this.setAgentState(des.id, {
        visualState: 'TASK_FINISHED',
        targetZone: deskZone(des.id),
        statusDetail: 'Finished!',
      });
      this.setAgentState(pm.id, {
        visualState: 'IDLE',
        targetZone: deskZone(pm.id),
        statusDetail: 'Reviewing the plan',
        collaboratingWith: null,
      });
      this.setAgentState(qa.id, {
        visualState: 'WORKING',
        targetZone: deskZone(qa.id),
        statusDetail: 'Checking the latest work',
        activeTool: 'run_command',
      });
      this.setAgentState(eng.id, {
        visualState: 'IDLE',
        targetZone: 'coffee_lounge',
        statusDetail: 'Celebrating with coffee',
      });

      await sleep(3500);

      // Return everyone cleanly to IDLE at their desks
      for (const a of agents) {
        this.setAgentState(a.id, {
          visualState: 'IDLE',
          targetZone: deskZone(a.id),
          statusDetail: 'Ready for next task',
          activeTool: null,
          collaboratingWith: null,
        });
      }
    } finally {
      for (const a of agents) this.busyAgents.delete(a.id);
    }
  }

  private dispatchPendingTasks(specificAgentId?: string): number {
    const tasks = this.store.getTasks();
    const pending = tasks.filter(
      (t) =>
        (t.status === 'assigned' || t.status === 'backlog') &&
        t.assigneeId &&
        (!specificAgentId || t.assigneeId === specificAgentId) &&
        !this.busyAgents.has(t.assigneeId)
    );

    const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 };
    pending.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

    const startedAgents = new Set<string>();
    let count = 0;
    for (const task of pending) {
      if (!task.assigneeId || startedAgents.has(task.assigneeId)) continue;
      const agent = this.store.getAgent(task.assigneeId);
      if (!agent || agent.visualState === 'HAS_QUESTION') continue;
      startedAgents.add(task.assigneeId);
      count++;
      void this.executeTask(task.id).catch((err) => {
        this.emitActivity({
          agentId: task.assigneeId,
          kind: 'error',
          summary: `Auto-dispatch failed for ${task.title}`,
          detail: String(err),
        });
      });
    }
    return count;
  }

  private async runAndApplyTurn(params: {
    agent: AgentProfile;
    task: TaskItem | null;
    prompt: string;
    isResume?: boolean;
    ceoAnswer?: string;
    isStandup?: boolean;
    isHeartbeat?: boolean;
    stayInMeetingRoom?: boolean;
    /** Direct chat: the reply goes back to the CEO as a DM, not to the team channel. */
    replyToCeo?: boolean;
  }) {
    const { agent, task, prompt, isResume, ceoAnswer, isStandup, isHeartbeat, stayInMeetingRoom, replyToCeo } = params;
    const settings = this.store.getSettings();
    const workZone: OfficeZone = stayInMeetingRoom ? 'meeting_room' : deskZone(agent.id);

    const callbacks: RunnerCallbacks = {
      onConversationId: (convId) => {
        this.store.updateAgent(agent.id, { conversationId: convId });
      },
      onThought: (text) => {
        this.setAgentState(agent.id, {
          visualState: stayInMeetingRoom ? 'COLLABORATING' : 'THINKING',
          targetZone: workZone,
          statusDetail: text.slice(0, 72),
          activeTool: null,
        });
        this.broadcast({
          type: 'agent_stream',
          payload: { agentId: agent.id, taskId: task?.id ?? null, kind: 'thought', text },
        });
      },
      onTool: (toolName, detail) => {
        this.setAgentState(agent.id, {
          visualState: 'WORKING',
          targetZone: workZone,
          statusDetail: detail ? `${toolName}: ${detail}` : `Using ${toolName}`,
          activeTool: toolName,
        });
        this.broadcast({
          type: 'agent_stream',
          payload: {
            agentId: agent.id,
            taskId: task?.id ?? null,
            kind: 'tool',
            text: detail ? `${toolName} — ${detail}` : toolName,
            toolName,
          },
        });
        this.emitActivity({
          agentId: agent.id,
          kind: 'tool',
          summary: `${agent.name} ran ${toolName}`,
          detail,
        });
      },
      onDelta: (text) => {
        this.setAgentState(agent.id, {
          visualState: stayInMeetingRoom ? 'COLLABORATING' : 'WORKING',
          targetZone: workZone,
        });
        this.broadcast({
          type: 'agent_stream',
          payload: { agentId: agent.id, taskId: task?.id ?? null, kind: 'delta', text },
        });
      },
    };

    try {
      const workspaceDir = this.getWorkspaceDir();
      fs.mkdirSync(workspaceDir, { recursive: true });
      const useAgy = settings.runnerMode === 'agy' && this.agyAvailable;
      const useClaude = settings.runnerMode === 'claude' && this.claudeAvailable;
      const result = useAgy
        ? await runAgyTurn({
            agent,
            prompt,
            workspaceDir,
            permissionMode: settings.agyPermissionMode,
            callbacks,
          })
        : useClaude
          ? await runClaudeTurn({
              agent,
              prompt,
              workspaceDir,
              permissionMode: settings.agyPermissionMode,
              callbacks,
              resume: Boolean(isResume || replyToCeo),
            })
          : await runDemoTurn({
              agent,
              task,
              prompt,
              workspaceDir,
              isResume,
              ceoAnswer,
              isStandup,
              isHeartbeat,
              team: this.store.getAgents(),
              mission: settings.mission,
              callbacks,
            });

      const refreshed = this.store.getAgent(agent.id) ?? agent;
      this.store.updateAgent(agent.id, {
        conversationId: result.conversationId ?? refreshed.conversationId,
        dailyRuns: refreshed.dailyRuns + 1,
        totalTokens: refreshed.totalTokens + result.tokensUsed,
      });

      this.broadcast({
        type: 'agent_stream',
        payload: {
          agentId: agent.id,
          taskId: task?.id ?? null,
          kind: 'done',
          text: result.structured.summary,
        },
      });

      await this.applyStructuredOutcome(agent, task, result.structured, Boolean(replyToCeo));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.setAgentState(agent.id, {
        visualState: 'ERROR',
        targetZone: deskZone(agent.id),
        statusDetail: `Error: ${errMsg.slice(0, 70)}`,
        activeTool: null,
      });
      if (task) {
        const failed = this.store.updateTask(task.id, { status: 'assigned', resultSummary: `Error: ${errMsg}` });
        if (failed) this.broadcast({ type: 'task_updated', payload: failed });
      }
      this.broadcast({
        type: 'agent_stream',
        payload: { agentId: agent.id, taskId: task?.id ?? null, kind: 'error', text: errMsg },
      });
      this.emitActivity({
        agentId: agent.id,
        kind: 'error',
        summary: `${agent.name} encountered an error`,
        detail: errMsg,
      });
    }
  }

  private async applyStructuredOutcome(
    agent: AgentProfile,
    task: TaskItem | null,
    outcome: StructuredTurnResult,
    replyToCeo = false
  ) {
    const settings = this.store.getSettings();

    // 1. Post team messages and trigger brief collaborating walk if directed at a coworker
    let collabPartner: string | null = null;
    for (const msg of outcome.messages) {
      const toId = msg.to_id === 'all' ? null : this.resolveTeammate(msg.to_id);
      const created = this.store.createMessage({
        fromId: agent.id,
        fromName: agent.name,
        toId,
        channel: toId ? 'dm' : 'general',
        content: msg.content,
      });
      this.broadcast({ type: 'message_created', payload: created });
      if (toId && toId !== agent.id) {
        collabPartner = toId;
      }
    }

    // 2. Create proactive follow-up / delegated tasks (respecting maxDelegationDepth)
    const nextDepth = (task?.depth ?? 0) + 1;
    if (outcome.proposed_tasks.length > 0 && nextDepth <= settings.maxDelegationDepth) {
      for (const pt of outcome.proposed_tasks.slice(0, 4)) {
        const created = this.store.createTask({
          title: pt.title,
          description: pt.description,
          priority: pt.priority,
          assigneeId: this.resolveTeammate(pt.assignee_id) ?? this.leadId() ?? agent.id,
          createdBy: agent.id,
          status: 'assigned',
          parentTaskId: task?.id ?? null,
          depth: nextDepth,
        });
        this.broadcast({ type: 'task_updated', payload: created });
        this.emitActivity({
          agentId: agent.id,
          kind: 'task',
          summary: `${agent.name} added "${created.title}" for ${this.store.getAgent(created.assigneeId ?? '')?.name ?? 'the team'}`,
        });
      }
    }

    // 3. Handle Question (Human-in-the-loop pause!)
    if (outcome.status === 'needs_input' && outcome.question) {
      const q = this.store.createQuestion({
        agentId: agent.id,
        taskId: task?.id ?? null,
        question: outcome.question.text,
        options: outcome.question.options,
        urgency: outcome.question.urgency,
      });
      this.broadcast({ type: 'question_created', payload: q });

      if (task) {
        const paused = this.store.updateTask(task.id, {
          status: 'waiting_for_human',
          resultSummary: outcome.summary,
          deliverablePaths: outcome.deliverable_paths,
        })!;
        this.broadcast({ type: 'task_updated', payload: paused });
      }

      this.setAgentState(agent.id, {
        visualState: 'HAS_QUESTION',
        targetZone: 'ceo_desk',
        statusDetail: `Question: ${outcome.question.text.slice(0, 64)}`,
        activeTool: null,
        collaboratingWith: null,
      });
      this.emitActivity({
        agentId: agent.id,
        kind: 'question',
        summary: `${agent.name} has a question for you`,
        detail: outcome.question.text,
      });
      return;
    }

    // 4. Handle Task Completion -> optional handoff walk + celebration confetti!
    if (task && outcome.status === 'completed') {
      const doneTask = this.store.updateTask(task.id, {
        status: 'done',
        resultSummary: outcome.summary,
        deliverablePaths: outcome.deliverable_paths,
      })!;
      this.broadcast({ type: 'task_updated', payload: doneTask });
    }

    // Direct chats always answer the CEO; other turns post their summary to the team if they said nothing else.
    if (outcome.summary && (replyToCeo || (outcome.messages.length === 0 && outcome.status !== 'no_op'))) {
      const created = this.store.createMessage({
        fromId: agent.id,
        fromName: agent.name,
        toId: replyToCeo ? 'ceo' : null,
        channel: replyToCeo ? 'dm' : 'general',
        content: outcome.summary,
      });
      this.broadcast({ type: 'message_created', payload: created });
    }

    if (collabPartner && !this.busyAgents.has(collabPartner)) {
      const partnerZone: OfficeZone = deskZone(collabPartner);
      this.setAgentState(agent.id, {
        visualState: 'COLLABORATING',
        targetZone: partnerZone,
        statusDetail: `Handing off to ${this.store.getAgent(collabPartner)?.name.split(' ')[0] ?? 'a teammate'}`,
        activeTool: null,
        collaboratingWith: collabPartner,
      });
      await sleep(2400);
    }

    if (outcome.status === 'completed') {
      const deliverables = outcome.deliverable_paths.filter(Boolean);
      const shouldDeliverToCeo = Boolean(task) || deliverables.length > 0;

      if (shouldDeliverToCeo) {
        const delivery = this.store.createDelivery({
          taskId: task?.id ?? null,
          taskTitle: task?.title ?? `${agent.name}'s Deliverable`,
          agentId: agent.id,
          agentName: agent.name,
          agentTitle: agent.title,
          agentAccent: agent.accentColor,
          agentShirtColor: agent.shirtColor,
          summary: outcome.summary,
          deliverablePaths: deliverables,
        });
        this.broadcast({ type: 'work_delivered', payload: delivery });
        this.broadcast({
          type: 'workspace_updated',
          payload: { info: this.getWorkspaceInfo(), files: this.listWorkspaceFiles() },
        });

        this.setAgentState(agent.id, {
          visualState: 'DELIVERING',
          targetZone: 'ceo_desk',
          currentTaskId: null,
          statusDetail:
            deliverables.length > 0
              ? `Bringing ${deliverables[0]} to you`
              : `Bringing "${task?.title ?? 'work'}" to you`,
          activeTool: null,
          collaboratingWith: null,
        });
        this.emitActivity({
          agentId: agent.id,
          kind: 'delivery',
          summary: `${agent.name} walked to your desk with ${deliverables[0] ?? task?.title ?? 'completed work'}`,
        });

        // Politely return to desk after 14s if user hasn't clicked yet (folder stays on CEO desk!)
        const nextZone: OfficeZone = Math.random() < 0.35 ? 'coffee_lounge' : deskZone(agent.id);
        setTimeout(() => {
          if (this.busyAgents.has(agent.id)) return;
          const curr = this.store.getAgent(agent.id);
          if (curr && curr.visualState === 'DELIVERING') {
            this.setAgentState(agent.id, {
              visualState: 'IDLE',
              targetZone: nextZone,
              statusDetail: nextZone === 'coffee_lounge' ? 'Left the file on your desk · coffee break' : 'Left the file on your desk',
            });
          }
        }, 14_000);
      } else {
        this.setAgentState(agent.id, {
          visualState: 'TASK_FINISHED',
          targetZone: deskZone(agent.id),
          currentTaskId: null,
          statusDetail: outcome.summary.slice(0, 72),
          activeTool: null,
          collaboratingWith: null,
        });
        this.emitActivity({
          agentId: agent.id,
          kind: 'task',
          summary: `${agent.name} completed work: ${outcome.summary.slice(0, 90)}`,
        });

        const nextZone: OfficeZone = Math.random() < 0.35 ? 'coffee_lounge' : deskZone(agent.id);
        setTimeout(() => {
          if (this.busyAgents.has(agent.id)) return;
          const curr = this.store.getAgent(agent.id);
          if (curr && curr.visualState === 'TASK_FINISHED') {
            this.setAgentState(agent.id, {
              visualState: 'IDLE',
              targetZone: nextZone,
              statusDetail: nextZone === 'coffee_lounge' ? 'Grabbing a quick coffee' : 'Ready for next task',
            });
          }
        }, 4200);
      }
    } else {
      this.setAgentState(agent.id, {
        visualState: 'IDLE',
        targetZone: deskZone(agent.id),
        currentTaskId: null,
        statusDetail: outcome.summary.slice(0, 72),
        activeTool: null,
        collaboratingWith: null,
      });
    }

    // If Autopilot is enabled, automatically dispatch any newly proposed tasks!
    if (settings.autopilotEnabled) {
      setTimeout(() => this.dispatchPendingTasks(), 1200);
    }
  }

  private buildContextHeader(agent: AgentProfile): string {
    const settings = this.store.getSettings();
    const tasks = this.store.getTasks().filter((t) => t.status !== 'done').slice(0, 12);
    const recentMsgs = this.store.getMessages(8);
    const clip = (text: string) => (text.length > 240 ? `${text.slice(0, 240)}…` : text);
    const files = this.listWorkspaceFiles().slice(0, 20);

    return [
      `# Company: ${settings.companyName}`,
      `Mission: ${settings.mission}`,
      `You are ${agent.name}, ${agent.title}${agent.department ? ` in ${agent.department}` : ''} (your id: "${agent.id}").`,
      `Your responsibilities: ${agent.systemPrompt || WORK_STYLES[agent.role].blurb}`,
      `Save your work under ${WORK_STYLES[agent.role].folder}/ unless the task says otherwise.`,
      '',
      '## Team (use these ids for assignee_id and to_id)',
      describeRoster(this.store.getAgents()),
      '',
      '## Current Workspace Files',
      files.length > 0 ? files.map((f) => `- ${f.path}`).join('\n') : '(empty workspace)',
      '',
      '## Task Board',
      tasks.length > 0
        ? tasks.map((t) => `- [${t.status}] (${t.priority}, assignee: ${t.assigneeId ?? 'none'}) ${t.title}`).join('\n')
        : '(no tasks yet)',
      '',
      '## Recent Team Chat',
      recentMsgs.length > 0
        ? recentMsgs.map((m) => `- ${m.fromName}: ${clip(m.content)}`).join('\n')
        : '(no messages yet)',
      '',
      '## How to work',
      '- Work directly in the current directory (the company workspace) and produce real files.',
      '- The CEO is not technical: write summaries and questions in plain, friendly language.',
      '- If your work leads naturally to a follow-up for a teammate, add it to proposed_tasks with their id.',
      '- If you need a decision from the CEO, set status to "needs_input" and ask one clear question with 2–4 options.',
      '- Always finish with the required structured JSON response.',
      '',
      '## Work efficiently (every step uses the company plan)',
      '- Do only what the task asks. No extras, rewrites or "nice to have" work.',
      '- Find before you read: use Glob/Grep to locate what you need, then read only those files (or the relevant lines of large ones). Never read the whole workspace.',
      '- Do not re-read a file you already read or just wrote in this turn.',
      '- Change files with small Edit calls instead of rewriting whole files.',
      '- Keep command output short (e.g. pipe to head/tail). Do not install packages unless the task needs them.',
      '- Stop as soon as the task is done. Keep the summary to 1–3 short sentences.',
      '- Propose a task only when it clearly matters for the mission, and never one already on the board.',
    ].join('\n');
  }

  private buildTaskPrompt(agent: AgentProfile, task: TaskItem, extra?: string): string {
    return [
      this.buildContextHeader(agent),
      '',
      '## Assigned Task',
      `Title: ${task.title}`,
      `Priority: ${task.priority}`,
      `Description: ${task.description}`,
      extra ? `\n## CEO Follow-up / Answer\n${extra}` : '',
    ].join('\n');
  }

  private buildDirectChatPrompt(agent: AgentProfile, message: string): string {
    return [
      this.buildContextHeader(agent),
      '',
      '## Direct Message from CEO',
      message,
      '',
      'Reply as yourself, in a friendly and plain way. Your "summary" is shown to the CEO as your chat reply, so write it as a direct answer to them.',
      'Create or edit workspace files if they asked for something concrete, propose follow-up tasks if useful, and return your structured JSON result.',
    ].join('\n');
  }

  private buildStandupPrompt(pm: AgentProfile): string {
    return [
      this.buildContextHeader(pm),
      '',
      '## Daily Team Meeting',
      'Lead today’s team meeting. Review the mission, workspace files and task board.',
      '1. Post a short summary for everyone in messages (to_id: "all").',
      '2. Propose 2–3 concrete, high-impact tasks in proposed_tasks, spread across the teammates best suited to them (do not duplicate open tasks).',
      '3. If a strategic product direction choice is needed from the CEO, set status to "needs_input" with a clear question; otherwise set status to "completed".',
    ].join('\n');
  }

  private buildHeartbeatPrompt(agent: AgentProfile): string {
    return [
      this.buildContextHeader(agent),
      '',
      '## Proactive Heartbeat Check-In',
      'You have a moment between tasks. Scan the workspace and task board through your role lens.',
      '- If you notice a genuinely useful improvement, missing artifact, or test gap, propose 1 focused task in proposed_tasks (assigned to yourself or a teammate) and post a brief note in messages.',
      '- If everything is already well-covered on the board, return status: "no_op" with a brief summary.',
    ].join('\n');
  }

  private startSchedulers() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.standupCheckTimer) clearInterval(this.standupCheckTimer);

    const settings = this.store.getSettings();
    const intervalMs = Math.max(20, settings.heartbeatSeconds) * 1000;

    this.heartbeatTimer = setInterval(() => {
      const current = this.store.getSettings();
      if (!current.autopilotEnabled) return;
      void this.triggerProactiveHeartbeat().catch(() => {});
    }, intervalMs);

    this.resetRunsIfNewDay();
    this.standupCheckTimer = setInterval(() => {
      this.resetRunsIfNewDay();
      const current = this.store.getSettings();
      if (!current.autopilotEnabled) return;
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = now.toISOString().slice(0, 10);
      if (hhmm === current.dailyStandupTime && this.lastStandupDate !== today) {
        this.lastStandupDate = today;
        void this.runDailyStandup().catch(() => {});
      }
    }, 30_000);
  }
}
