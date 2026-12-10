/** Work style: drives desk props and default output folder. Labels live in shared/company.ts. */
export type AgentRole = 'pm' | 'engineer' | 'designer' | 'qa' | 'writer' | 'analyst' | 'marketer' | 'support';

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh';

export type AgentVisualState =
  | 'IDLE'
  | 'WALKING'
  | 'TASK_RECEIVED'
  | 'THINKING'
  | 'WORKING'
  | 'COLLABORATING'
  | 'HAS_QUESTION'
  | 'DELIVERING'
  | 'TASK_FINISHED'
  | 'ERROR';

export type OfficeZone =
  | `desk:${string}` // an employee's own desk, keyed by agent id
  | 'task_board'
  | 'meeting_room'
  | 'coffee_lounge'
  | 'ceo_desk';

export type TaskStatus =
  | 'backlog'
  | 'assigned'
  | 'in_progress'
  | 'waiting_for_human'
  | 'in_review'
  | 'done';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type RunnerMode = 'agy' | 'claude' | 'demo';

export type LightingPreset = 'day' | 'sunset' | 'night';

export type WorkspaceFileKind = 'image' | 'website' | 'document' | 'code' | 'pdf' | 'binary';

export interface AgentProfile {
  id: string;
  name: string;
  title: string;
  department: string;
  role: AgentRole;
  accentColor: string;
  shirtColor: string;
  hairColor: string;
  skinTone: string;
  model: string;
  effort: EffortLevel;
  systemPrompt: string;
  conversationId: string | null;
  visualState: AgentVisualState;
  targetZone: OfficeZone;
  currentTaskId: string | null;
  statusDetail: string;
  activeTool: string | null;
  collaboratingWith: string | null;
  dailyRuns: number;
  maxDailyRuns: number;
  totalTokens: number;
  lastActiveAt: string | null;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  createdBy: string;
  parentTaskId: string | null;
  depth: number;
  resultSummary: string | null;
  deliverablePaths: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentQuestion {
  id: string;
  agentId: string;
  taskId: string | null;
  question: string;
  options: string[];
  urgency: 'low' | 'normal' | 'high';
  status: 'pending' | 'answered';
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
}

export interface CompanyMessage {
  id: string;
  fromId: string;
  fromName: string;
  toId: string | null; // null = #general / standup broadcast
  channel: 'general' | 'standup' | 'dm' | 'system';
  content: string;
  createdAt: string;
}

export interface ActivityEvent {
  id: string;
  agentId: string | null;
  kind: 'thought' | 'tool' | 'state' | 'task' | 'question' | 'message' | 'error' | 'ritual' | 'delivery';
  summary: string;
  detail?: string;
  timestamp: string;
}

export interface CompanySettings {
  companyName: string;
  mission: string;
  runnerMode: RunnerMode;
  defaultModel: string;
  autopilotEnabled: boolean;
  heartbeatSeconds: number;
  dailyStandupTime: string; // HH:MM
  maxDelegationDepth: number;
  agyPermissionMode: 'plan' | 'accept-edits' | 'auto';
  workspacePath: string;
  workspaceConfigured: boolean;
}

export interface WorkspaceFileEntry {
  path: string;
  name: string;
  size: number;
  updatedAt: string;
  kind: WorkspaceFileKind;
  extension: string;
  mimeType: string;
}

export interface WorkspaceFileContent {
  path: string;
  name: string;
  size: number;
  updatedAt: string;
  kind: WorkspaceFileKind;
  extension: string;
  mimeType: string;
  content: string | null;
  rawUrl: string | null;
  siteUrl: string | null;
}

export interface WorkspaceBrowseEntry {
  name: string;
  path: string;
  isDirectory: boolean;
}

export interface WorkspaceInfo {
  currentPath: string;
  displayName: string;
  configured: boolean;
  defaultPath: string;
  homePath: string;
  recentPaths: string[];
  exists: boolean;
  fileCount: number;
}

export interface WorkDelivery {
  id: string;
  taskId: string | null;
  taskTitle: string;
  agentId: string;
  agentName: string;
  agentTitle: string;
  agentAccent: string;
  agentShirtColor: string;
  summary: string;
  deliverablePaths: string[];
  deliveredAt: string;
  opened: boolean;
}

export interface CompanySnapshot {
  settings: CompanySettings;
  agents: AgentProfile[];
  tasks: TaskItem[];
  questions: AgentQuestion[];
  messages: CompanyMessage[];
  activities: ActivityEvent[];
  deliveries: WorkDelivery[];
  availableModels: Array<{ id: string; label: string }>;
  agyAvailable: boolean;
  claudeAvailable: boolean;
  workspaceInfo: WorkspaceInfo;
}

export type ServerWsMessage =
  | { type: 'snapshot'; payload: CompanySnapshot }
  | { type: 'agent_updated'; payload: AgentProfile }
  | { type: 'task_updated'; payload: TaskItem }
  | { type: 'question_created'; payload: AgentQuestion }
  | { type: 'question_answered'; payload: AgentQuestion }
  | { type: 'message_created'; payload: CompanyMessage }
  | { type: 'activity'; payload: ActivityEvent }
  | { type: 'settings_updated'; payload: CompanySettings }
  | { type: 'workspace_updated'; payload: { info: WorkspaceInfo; files: WorkspaceFileEntry[] } }
  | { type: 'work_delivered'; payload: WorkDelivery }
  | {
      type: 'agent_stream';
      payload: {
        agentId: string;
        taskId: string | null;
        kind: 'delta' | 'thought' | 'tool' | 'done' | 'error';
        text: string;
        toolName?: string;
      };
    };
