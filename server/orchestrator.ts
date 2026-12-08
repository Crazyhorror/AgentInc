import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ActivityEvent,
  AgentProfile,
  AgentQuestion,
  AgentRole,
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
import { CompanyStore, DEFAULT_WORKSPACE_DIR, ROLE_TO_DESK } from './db.js';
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
        statusDetail: 'Deliverable handed over to CEO!',
      });
      const nextZone: OfficeZone = Math.random() < 0.35 ? 'coffee_lounge' : ROLE_TO_DESK[agent.role];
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

  updateAgentConfig(
    agentId: string,
    patch: Partial<Pick<AgentProfile, 'model' | 'effort' | 'systemPrompt' | 'maxDailyRuns'>>
  ): AgentProfile | null {
    const existing = this.store.getAgent(agentId);
    if (!existing) return null;
    const normalizedPatch: Partial<AgentProfile> = { ...patch };
    if (patch.model !== undefined || patch.effort !== undefined) {
      const synced = normalizeAgentModelAndEffort(
        this.availableModels,
        patch.model ?? existing.model,
        patch.effort ?? existing.effort,
        patch.effort !== undefined && patch.model === undefined
      );
      normalizedPatch.model = synced.model;
      normalizedPatch.effort = synced.effort;
    }
    const updated = this.store.updateAgent(agentId, normalizedPatch);
    if (updated) {
      this.broadcast({ type: 'agent_updated', payload: updated });
    }
    return updated;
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
      assigneeId: input.assigneeId ?? 'pm',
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
    const agentId = task.assigneeId ?? 'pm';
    const agent = this.store.getAgent(agentId);
    if (!agent) throw new Error('Assigned agent not found');
    if (this.busyAgents.has(agentId)) {
      throw new Error(`${agent.name} is currently busy with another task.`);
    }
    if (agent.dailyRuns >= agent.maxDailyRuns) {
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
        targetZone: ROLE_TO_DESK[agent.role],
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
        targetZone: ROLE_TO_DESK[agent.role],
        statusDetail: 'Responding to CEO message',
        activeTool: null,
      });

      const prompt = this.buildDirectChatPrompt(agent, message);
      await this.runAndApplyTurn({
        agent,
        task: null,
        prompt,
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
      summary: `CEO answered ${q.agentId.toUpperCase()}'s question`,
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
        targetZone: ROLE_TO_DESK[agent.role],
        statusDetail: 'Received CEO guidance',
      });
    }

    return q;
  }

  async runDailyStandup() {
    const pm = this.store.getAgent('pm');
    if (!pm) return;
    if (this.busyAgents.has('pm')) {
      throw new Error('Maya (PM) is currently busy.');
    }

    // Gather all idle agents to the Meeting Room for the standup huddle!
    const allAgents = this.store.getAgents();
    for (const a of allAgents) {
      if (!this.busyAgents.has(a.id)) {
        this.setAgentState(a.id, {
          visualState: 'COLLABORATING',
          targetZone: 'meeting_room',
          statusDetail: 'In Daily Standup huddle',
          collaboratingWith: 'pm',
        });
      }
    }

    this.emitActivity({
      agentId: 'pm',
      kind: 'ritual',
      summary: 'Daily Standup started in the Meeting Room',
    });

    this.busyAgents.add('pm');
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
        if (a.id !== 'pm' && !this.busyAgents.has(a.id) && a.visualState === 'COLLABORATING') {
          this.setAgentState(a.id, {
            visualState: 'IDLE',
            targetZone: ROLE_TO_DESK[a.role],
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
      this.busyAgents.delete('pm');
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

    // Otherwise pick an idle employee to do a lightweight proactive scan
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (chosen.dailyRuns >= chosen.maxDailyRuns || this.busyAgents.has(chosen.id)) return;

    this.busyAgents.add(chosen.id);
    try {
      this.setAgentState(chosen.id, {
        visualState: 'THINKING',
        targetZone: ROLE_TO_DESK[chosen.role],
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
      // 1. Maya receives a task and walks to the Kanban Task Board
      this.setAgentState('pm', {
        visualState: 'TASK_RECEIVED',
        targetZone: 'task_board',
        statusDetail: 'Grabbing new sprint ticket!',
      });
      // Liam starts typing furiously at dual monitors
      this.setAgentState('engineer', {
        visualState: 'WORKING',
        targetZone: 'desk_engineer',
        statusDetail: 'Coding PulseBoard timer',
        activeTool: 'write_file',
      });
      // Sofia walks to CEO desk with a question!
      this.setAgentState('designer', {
        visualState: 'HAS_QUESTION',
        targetZone: 'ceo_desk',
        statusDetail: 'Waiting for CEO palette decision',
      });
      // Noah grabs coffee in the lounge
      this.setAgentState('qa', {
        visualState: 'IDLE',
        targetZone: 'coffee_lounge',
        statusDetail: 'Grabbing espresso break',
      });

      await sleep(3600);

      // 2. Maya & Noah meet at the Meeting Room to collaborate
      this.setAgentState('pm', {
        visualState: 'COLLABORATING',
        targetZone: 'meeting_room',
        statusDetail: 'Syncing QA plan with Noah',
        collaboratingWith: 'qa',
      });
      this.setAgentState('qa', {
        visualState: 'COLLABORATING',
        targetZone: 'meeting_room',
        statusDetail: 'Reviewing edge cases with Maya',
        collaboratingWith: 'pm',
      });
      // Liam finishes and walks over to hand a physical 3D dossier to the CEO!
      const sampleFiles = this.listWorkspaceFiles();
      const showcaseDeliverables =
        sampleFiles.find((f) => f.kind === 'website')?.path
          ? [sampleFiles.find((f) => f.kind === 'website')!.path, ...sampleFiles.filter((f) => f.kind !== 'website').slice(0, 2).map((f) => f.path)]
          : sampleFiles.slice(0, 2).map((f) => f.path);

      const engAgent = this.store.getAgent('engineer');
      if (engAgent && showcaseDeliverables.length > 0) {
        const delivery = this.store.createDelivery({
          taskId: null,
          taskTitle: 'PulseBoard Interactive Build',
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
      this.setAgentState('engineer', {
        visualState: 'DELIVERING',
        targetZone: 'ceo_desk',
        statusDetail: 'Handing completed dossier to CEO!',
        activeTool: null,
      });
      // Sofia goes back to desk thinking
      this.setAgentState('designer', {
        visualState: 'THINKING',
        targetZone: 'desk_designer',
        statusDetail: 'Refining design tokens...',
      });

      await sleep(4200);

      // 3. Everyone celebrates or settles back to desks / lounge
      this.setAgentState('designer', {
        visualState: 'TASK_FINISHED',
        targetZone: 'desk_designer',
        statusDetail: 'Design system complete!',
      });
      this.setAgentState('pm', {
        visualState: 'IDLE',
        targetZone: 'desk_pm',
        statusDetail: 'Reviewing product roadmap',
        collaboratingWith: null,
      });
      this.setAgentState('qa', {
        visualState: 'WORKING',
        targetZone: 'desk_qa',
        statusDetail: 'Running automated test suite',
        activeTool: 'run_command',
      });
      this.setAgentState('engineer', {
        visualState: 'IDLE',
        targetZone: 'coffee_lounge',
        statusDetail: 'Celebrating with coffee',
      });

      await sleep(3500);

      // Return everyone cleanly to IDLE at their desks
      for (const a of agents) {
        this.setAgentState(a.id, {
          visualState: 'IDLE',
          targetZone: ROLE_TO_DESK[a.role],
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
  }) {
    const { agent, task, prompt, isResume, ceoAnswer, isStandup, isHeartbeat, stayInMeetingRoom } = params;
    const settings = this.store.getSettings();
    const deskZone = stayInMeetingRoom ? 'meeting_room' : ROLE_TO_DESK[agent.role];

    const callbacks: RunnerCallbacks = {
      onConversationId: (convId) => {
        this.store.updateAgent(agent.id, { conversationId: convId });
      },
      onThought: (text) => {
        this.setAgentState(agent.id, {
          visualState: stayInMeetingRoom ? 'COLLABORATING' : 'THINKING',
          targetZone: deskZone,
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
          targetZone: deskZone,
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
          targetZone: deskZone,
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

      await this.applyStructuredOutcome(agent, task, result.structured);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.setAgentState(agent.id, {
        visualState: 'ERROR',
        targetZone: ROLE_TO_DESK[agent.role],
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
    outcome: StructuredTurnResult
  ) {
    const settings = this.store.getSettings();

    // 1. Post team messages and trigger brief collaborating walk if directed at a coworker
    let collabPartner: AgentRole | null = null;
    for (const msg of outcome.messages) {
      const created = this.store.createMessage({
        fromId: agent.id,
        fromName: agent.name,
        toId: msg.to_role === 'all' ? null : msg.to_role,
        channel: msg.to_role === 'all' ? 'general' : 'dm',
        content: msg.content,
      });
      this.broadcast({ type: 'message_created', payload: created });
      if (msg.to_role !== 'all' && msg.to_role !== agent.role) {
        collabPartner = msg.to_role;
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
          assigneeId: pt.assignee_role,
          createdBy: agent.id,
          status: 'assigned',
          parentTaskId: task?.id ?? null,
          depth: nextDepth,
        });
        this.broadcast({ type: 'task_updated', payload: created });
        this.emitActivity({
          agentId: agent.id,
          kind: 'task',
          summary: `${agent.name} proactively created "${created.title}" for ${pt.assignee_role.toUpperCase()}`,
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
        summary: `${agent.name} has a question for the CEO`,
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

    // Post summary to #general if it was a direct chat or standup without explicit messages
    if (outcome.messages.length === 0 && outcome.summary && outcome.status !== 'no_op') {
      const created = this.store.createMessage({
        fromId: agent.id,
        fromName: agent.name,
        toId: null,
        channel: 'general',
        content: outcome.summary,
      });
      this.broadcast({ type: 'message_created', payload: created });
    }

    if (collabPartner && !this.busyAgents.has(collabPartner)) {
      const partnerZone: OfficeZone = ROLE_TO_DESK[collabPartner];
      this.setAgentState(agent.id, {
        visualState: 'COLLABORATING',
        targetZone: partnerZone,
        statusDetail: `Handing off update to ${collabPartner.toUpperCase()}`,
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
              ? `Handing over ${deliverables[0]} to CEO`
              : `Delivering "${task?.title ?? 'work'}" to CEO`,
          activeTool: null,
          collaboratingWith: null,
        });
        this.emitActivity({
          agentId: agent.id,
          kind: 'delivery',
          summary: `${agent.name} walked to your desk with ${deliverables[0] ?? task?.title ?? 'completed work'}`,
        });

        // Politely return to desk after 14s if user hasn't clicked yet (folder stays on CEO desk!)
        const nextZone: OfficeZone = Math.random() < 0.35 ? 'coffee_lounge' : ROLE_TO_DESK[agent.role];
        setTimeout(() => {
          if (this.busyAgents.has(agent.id)) return;
          const curr = this.store.getAgent(agent.id);
          if (curr && curr.visualState === 'DELIVERING') {
            this.setAgentState(agent.id, {
              visualState: 'IDLE',
              targetZone: nextZone,
              statusDetail: nextZone === 'coffee_lounge' ? 'Left dossier on CEO desk · coffee break' : 'Left dossier on CEO desk',
            });
          }
        }, 14_000);
      } else {
        this.setAgentState(agent.id, {
          visualState: 'TASK_FINISHED',
          targetZone: ROLE_TO_DESK[agent.role],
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

        const nextZone: OfficeZone = Math.random() < 0.35 ? 'coffee_lounge' : ROLE_TO_DESK[agent.role];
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
        targetZone: ROLE_TO_DESK[agent.role],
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
    const tasks = this.store.getTasks().slice(0, 12);
    const recentMsgs = this.store.getMessages(8);
    const files = this.listWorkspaceFiles().slice(0, 20);

    return [
      `# Company Context (${settings.companyName})`,
      `Startup Mission: ${settings.mission}`,
      `Your Identity: ${agent.name} — ${agent.title} (role: "${agent.role}")`,
      `Role Charter: ${agent.systemPrompt}`,
      '',
      '## Teammates',
      '- pm: Maya Chen (Product Manager)',
      '- engineer: Liam Brooks (Software Engineer)',
      '- designer: Sofia Rossi (Product Designer)',
      '- qa: Noah Kim (QA Engineer)',
      '',
      '## Current Workspace Files',
      files.length > 0 ? files.map((f) => `- ${f.path}`).join('\n') : '(empty workspace)',
      '',
      '## Active Task Board',
      tasks.length > 0
        ? tasks.map((t) => `- [${t.status}] (${t.priority}, assignee: ${t.assigneeId ?? 'none'}) ${t.title}`).join('\n')
        : '(no tasks yet)',
      '',
      '## Recent Team Chat',
      recentMsgs.length > 0
        ? recentMsgs.map((m) => `- ${m.fromName}: ${m.content}`).join('\n')
        : '(no messages yet)',
      '',
      '## Operating Rules',
      '- Work directly inside the current directory (company-workspace) using file tools to produce real artifacts.',
      '- Be proactive: if your work naturally leads to a follow-up task for a teammate, add it in proposed_tasks.',
      '- If a crucial product/design/architecture decision needs human CEO sign-off, set status to "needs_input" and populate "question" with concise choices.',
      '- Always finish with the required structured JSON response matching the schema.',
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
      'Respond helpfully as your role, create/edit workspace files if asked, propose follow-up tasks if appropriate, and return your structured JSON result.',
    ].join('\n');
  }

  private buildStandupPrompt(pm: AgentProfile): string {
    return [
      this.buildContextHeader(pm),
      '',
      '## Daily Standup Ritual',
      'Lead today’s startup standup! Review the startup mission, current workspace files, and task board.',
      '1. Post a crisp standup summary in messages (to_role: "all").',
      '2. Propose 2–3 high-impact concrete tasks in proposed_tasks distributed across engineer, designer, and qa (avoid duplicating existing open tasks).',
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

    this.standupCheckTimer = setInterval(() => {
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
